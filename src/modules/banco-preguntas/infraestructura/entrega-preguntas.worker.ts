import { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { Pool } from 'pg';
import { setTimeout as esperar } from 'node:timers/promises';
import { crearConexionRabbitMQ } from '../../../compartido/infraestructura/conexion-rabbitmq';
import { ProcesarEntregaPreguntasUseCase } from '../aplicacion/procesar-entrega-preguntas.use-case';
import { COLA_ENTREGAS_PREGUNTAS, RabbitmqEntregaPreguntasAdapter } from './rabbitmq-entrega-preguntas.adapter';
import { COLA_ENTREGAS_ADMINISTRATIVAS_PDF, RabbitmqEntregaAdministrativaPdfAdapter } from './rabbitmq-entrega-administrativa-pdf.adapter';
import { ProcesarEntregaAdministrativaPdfUseCase } from '../aplicacion/procesar-entrega-administrativa-pdf.use-case';

const COLA_REINTENTOS = COLA_ENTREGAS_PREGUNTAS + '.reintentos';
const COLA_FALLOS = COLA_ENTREGAS_PREGUNTAS + '.fallos';
const MAX_REINTENTOS = 3;

export class EntregaPreguntasWorker {
  constructor(
    private readonly pool: Pool,
    private readonly publicador: RabbitmqEntregaPreguntasAdapter,
    private readonly procesar: ProcesarEntregaPreguntasUseCase,
    private readonly publicadorAdmin?: RabbitmqEntregaAdministrativaPdfAdapter,
    private readonly procesarAdmin?: ProcesarEntregaAdministrativaPdfUseCase,
  ) {}

  async ejecutar(): Promise<never> {
    for (;;) {
      try { await this.conectar(); } catch {
        console.error('Conexión del worker de entregas de preguntas interrumpida.');
      }
      await esperar(2000);
    }
  }

  private async conectar(): Promise<void> {
    const conexion = await crearConexionRabbitMQ();
    let activa = true;
    const cerrar = () => { activa = false; };
    conexion.on('error', cerrar);
    conexion.once('close', cerrar);
    try {
      const canal = await conexion.createConfirmChannel();
      canal.on('error', cerrar);
      canal.once('close', cerrar);
      await canal.assertQueue(COLA_FALLOS, { durable: true });
      await canal.assertQueue(COLA_ENTREGAS_PREGUNTAS, {
        durable: true, deadLetterExchange: '', deadLetterRoutingKey: COLA_FALLOS,
      });
      await canal.assertQueue(COLA_REINTENTOS, {
        durable: true, messageTtl: 5000, deadLetterExchange: '', deadLetterRoutingKey: COLA_ENTREGAS_PREGUNTAS,
      });
      if (this.publicadorAdmin && this.procesarAdmin) {
        const colaReintentosAdmin = COLA_ENTREGAS_ADMINISTRATIVAS_PDF + '.reintentos';
        const colaFallosAdmin = COLA_ENTREGAS_ADMINISTRATIVAS_PDF + '.fallos';
        await canal.assertQueue(colaFallosAdmin, { durable: true });
        await canal.assertQueue(COLA_ENTREGAS_ADMINISTRATIVAS_PDF, {
          durable: true, deadLetterExchange: '', deadLetterRoutingKey: colaFallosAdmin,
        });
        await canal.assertQueue(colaReintentosAdmin, {
          durable: true, messageTtl: 5000, deadLetterExchange: '', deadLetterRoutingKey: COLA_ENTREGAS_ADMINISTRATIVAS_PDF,
        });
      }
      await canal.prefetch(1);
      if (this.publicadorAdmin && this.procesarAdmin) {
        await canal.consume(COLA_ENTREGAS_ADMINISTRATIVAS_PDF, mensaje => {
          if (!mensaje) cerrar();
          else void this.consumirEntregaAdministrativa(canal, mensaje).catch(cerrar);
        });
      }
      await canal.consume(COLA_ENTREGAS_PREGUNTAS, mensaje => {
        if (!mensaje) cerrar();
        else void this.consumir(canal, mensaje).catch(cerrar);
      });
      while (activa) {
        try { await this.publicador.publicarPendiente(canal); } catch {
          console.error('No se pudo publicar una entrega pendiente.');
        }
        if (this.publicadorAdmin && this.procesarAdmin) {
          try { await this.publicadorAdmin.publicarPendiente(canal); } catch {
            console.error('No se pudo publicar una entrega administrativa pendiente.');
          }
        }
        await esperar(750);
      }
    } finally {
      await conexion.close().catch(() => {});
    }
  }

  async consumir(canal: ConfirmChannel, mensaje: ConsumeMessage): Promise<void> {
    let id: unknown;
    try { id = JSON.parse(mensaje.content.toString())?.entregaId; } catch {
      canal.nack(mensaje, false, false);
      return;
    }
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) {
      canal.nack(mensaje, false, false);
      return;
    }

    const cliente = await this.pool.connect();
    const lock = "hashtextextended('entrega-preguntas:' || $1, 0)";
    let tomado = false;
    let liberarConError = false;
    try {
      await cliente.query(`SELECT pg_advisory_lock(${lock})`, [id]);
      tomado = true;
      const intento = Number(mensaje.properties.headers?.intento ?? 0);
      try {
        if (intento > MAX_REINTENTOS) throw new Error('Reintentos agotados.');
        await this.procesar.ejecutar(id);
      } catch {
        if (intento < MAX_REINTENTOS) {
          await this.reintentar(canal, mensaje, intento + 1);
        } else {
          try { await this.procesar.registrarFallo(id); } catch {
            await this.reintentar(canal, mensaje, MAX_REINTENTOS + 1);
            canal.ack(mensaje);
            return;
          }
          canal.nack(mensaje, false, false);
          return;
        }
      }
      canal.ack(mensaje);
    } finally {
      if (tomado) {
        try { await cliente.query(`SELECT pg_advisory_unlock(${lock})`, [id]); } catch { liberarConError = true; }
      }
      cliente.release(liberarConError);
    }
  }

  private reintentar(canal: ConfirmChannel, mensaje: ConsumeMessage, intento: number): Promise<void> {
    return new Promise((resolver, rechazar) => {
      canal.sendToQueue(COLA_REINTENTOS, mensaje.content,
        { persistent: true, headers: { intento } }, error => error ? rechazar(error) : resolver());
    });
  }

  private async consumirEntregaAdministrativa(canal: ConfirmChannel, mensaje: ConsumeMessage): Promise<void> {
    if (!this.procesarAdmin) { canal.nack(mensaje, false, false); return; }
    let id: unknown;
    try { id = JSON.parse(mensaje.content.toString())?.entregaId; } catch {
      canal.nack(mensaje, false, false); return;
    }
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) {
      canal.nack(mensaje, false, false); return;
    }
    const cliente = await this.pool.connect();
    const lock = "hashtextextended('entrega-admin-pdf:' || $1, 0)";
    let tomado = false;
    let liberarConError = false;
    try {
      await cliente.query(`SELECT pg_advisory_lock(${lock})`, [id]);
      tomado = true;
      const intento = Number(mensaje.properties.headers?.intento ?? 0);
      try {
        if (intento > MAX_REINTENTOS) throw new Error('Reintentos agotados.');
        await this.procesarAdmin.ejecutar(id);
      } catch {
        if (intento < MAX_REINTENTOS) {
          await this.reintentarAdmin(canal, mensaje, intento + 1);
        } else {
          await this.procesarAdmin.registrarFallo(id);
          canal.nack(mensaje, false, false);
          return;
        }
      }
      canal.ack(mensaje);
    } finally {
      if (tomado) {
        try { await cliente.query(`SELECT pg_advisory_unlock(${lock})`, [id]); } catch { liberarConError = true; }
      }
      cliente.release(liberarConError);
    }
  }

  private reintentarAdmin(canal: ConfirmChannel, mensaje: ConsumeMessage, intento: number): Promise<void> {
    const cola = COLA_ENTREGAS_ADMINISTRATIVAS_PDF + '.reintentos';
    return new Promise((resolver, rechazar) => {
      canal.sendToQueue(cola, mensaje.content, { persistent: true, headers: { intento } },
        error => error ? rechazar(error) : resolver());
    });
  }
}
