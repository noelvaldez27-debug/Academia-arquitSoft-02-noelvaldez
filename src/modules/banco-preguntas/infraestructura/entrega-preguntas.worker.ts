import { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { Pool } from 'pg';
import { setTimeout as esperar } from 'node:timers/promises';
import { crearConexionRabbitMQ } from '../../../compartido/infraestructura/conexion-rabbitmq';
import { ProcesarEntregaPreguntasUseCase } from '../aplicacion/procesar-entrega-preguntas.use-case';
import { COLA_ENTREGAS_PREGUNTAS, RabbitmqEntregaPreguntasAdapter } from './rabbitmq-entrega-preguntas.adapter';
import { COLA_ENTREGAS_ADMINISTRATIVAS_PDF, RabbitmqEntregaAdministrativaPdfAdapter } from './rabbitmq-entrega-administrativa-pdf.adapter';
import { ProcesarEntregaAdministrativaPdfUseCase } from '../aplicacion/procesar-entrega-administrativa-pdf.use-case';
import { ProcesarExtraccionMaterialUseCase } from '../aplicacion/procesar-extraccion-material.use-case';
import { COLA_EXTRACCION_MATERIALES, PostgresMaterialExtraccionRepository } from './postgres-material-extraccion.repository';
import { COLA_SELECCION_SIMULACRO, PostgresSeleccionSimulacroRepository } from './postgres-seleccion-simulacro.repository';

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
    private readonly publicadorMaterial?: PostgresMaterialExtraccionRepository,
    private readonly procesarMaterial?: ProcesarExtraccionMaterialUseCase,
    private readonly seleccionSimulacro?: PostgresSeleccionSimulacroRepository,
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
      if(this.publicadorMaterial&&this.procesarMaterial){
        await canal.assertQueue(COLA_EXTRACCION_MATERIALES+'.fallos',{durable:true});
        await canal.assertQueue(COLA_EXTRACCION_MATERIALES,{durable:true,deadLetterExchange:'',deadLetterRoutingKey:COLA_EXTRACCION_MATERIALES+'.fallos'});
        await canal.assertQueue(COLA_EXTRACCION_MATERIALES+'.reintentos',{durable:true,messageTtl:5000,deadLetterExchange:'',deadLetterRoutingKey:COLA_EXTRACCION_MATERIALES});
      }
      if (this.seleccionSimulacro) {
        await canal.assertQueue(COLA_SELECCION_SIMULACRO + '.fallos', { durable: true });
        await canal.assertQueue(COLA_SELECCION_SIMULACRO, { durable: true,
          deadLetterExchange: '', deadLetterRoutingKey: COLA_SELECCION_SIMULACRO + '.fallos' });
        await canal.assertQueue(COLA_SELECCION_SIMULACRO + '.reintentos', { durable: true, messageTtl: 5000,
          deadLetterExchange: '', deadLetterRoutingKey: COLA_SELECCION_SIMULACRO });
      }
      await canal.prefetch(1);
      if (this.publicadorAdmin && this.procesarAdmin) {
        await canal.consume(COLA_ENTREGAS_ADMINISTRATIVAS_PDF, mensaje => {
          if (!mensaje) cerrar();
          else void this.consumirEntregaAdministrativa(canal, mensaje).catch(cerrar);
        });
      }
      if(this.publicadorMaterial&&this.procesarMaterial)await canal.consume(COLA_EXTRACCION_MATERIALES,mensaje=>{
        if(!mensaje)cerrar();else void this.consumirMaterial(canal,mensaje).catch(cerrar);
      });
      if (this.seleccionSimulacro) await canal.consume(COLA_SELECCION_SIMULACRO, mensaje => {
        if (!mensaje) cerrar(); else void this.consumirSeleccionSimulacro(canal, mensaje).catch(cerrar);
      });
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
        if(this.publicadorMaterial&&this.procesarMaterial){try{await this.publicadorMaterial.publicarPendiente(canal);}catch{
          console.error('No se pudo publicar una extracción académica pendiente.');
        }}
        if (this.seleccionSimulacro) { try { await this.seleccionSimulacro.publicarPendiente(canal); } catch {
          console.error('No se pudo publicar una selección de simulacro pendiente.');
        } }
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

  private async consumirMaterial(canal:ConfirmChannel,mensaje:ConsumeMessage):Promise<void>{
    if(!this.procesarMaterial){canal.nack(mensaje,false,false);return;}
    let id:unknown;try{id=JSON.parse(mensaje.content.toString())?.materialId;}catch{canal.nack(mensaje,false,false);return;}
    if(typeof id!=='string'||! /^[a-f0-9-]{36}$/i.test(id)){canal.nack(mensaje,false,false);return;}
    const cliente=await this.pool.connect(),lock="hashtextextended('material-extraccion:' || $1,0)";let tomado=false,liberarConError=false;
    try{
      await cliente.query(`SELECT pg_advisory_lock(${lock})`,[id]);tomado=true;
      const intento=Number(mensaje.properties.headers?.intento??0);
      try{if(intento>MAX_REINTENTOS)throw new Error('Reintentos agotados.');await this.procesarMaterial.ejecutar(id);}
      catch(error){
        const token=(error as {tokenExtraccion?:unknown})?.tokenExtraccion;
        if(intento<MAX_REINTENTOS){if(typeof token==='string')await this.procesarMaterial.reprogramar(id,token);await this.reintentarMaterial(canal,mensaje,intento+1);}
        else{if(typeof token==='string')await this.procesarMaterial.fallar(id,token);canal.nack(mensaje,false,false);return;}
      }
      canal.ack(mensaje);
    }finally{
      if(tomado){try{await cliente.query(`SELECT pg_advisory_unlock(${lock})`,[id]);}catch{liberarConError=true;}}
      cliente.release(liberarConError);
    }
  }
  private reintentarMaterial(canal:ConfirmChannel,mensaje:ConsumeMessage,intento:number):Promise<void>{
    return new Promise((resolve,reject)=>canal.sendToQueue(COLA_EXTRACCION_MATERIALES+'.reintentos',mensaje.content,
      {persistent:true,headers:{intento}},error=>error?reject(error):resolve()));
  }

  private async consumirSeleccionSimulacro(canal: ConfirmChannel, mensaje: ConsumeMessage): Promise<void> {
    if (!this.seleccionSimulacro) { canal.nack(mensaje, false, false); return; }
    let id: unknown;
    try { id = JSON.parse(mensaje.content.toString())?.solicitudId; } catch { canal.nack(mensaje, false, false); return; }
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/i.test(id)) { canal.nack(mensaje, false, false); return; }
    // La exclusión mutua pertenece al repositorio, que conserva su advisory lock
    // durante el procesamiento. No tomar otro cliente aquí: el repositorio requiere
    // una conexión adicional del pool para transacciones y consultas. Con pools
    // pequeños, retener ambas conexiones aquí y en el repositorio agotaba el pool
    // antes de iniciar el trabajo.
    const intento = Number(mensaje.properties.headers?.intento ?? 0);
    try {
      if (intento > MAX_REINTENTOS) throw new Error('Reintentos agotados.');
      await this.seleccionSimulacro.procesar(id);
    } catch {
      if (intento < MAX_REINTENTOS) await this.reintentarSeleccion(canal, mensaje, intento + 1);
      else { await this.seleccionSimulacro.fallar(id); canal.nack(mensaje, false, false); return; }
    }
    canal.ack(mensaje);
  }

  private reintentarSeleccion(canal: ConfirmChannel, mensaje: ConsumeMessage, intento: number): Promise<void> {
    return new Promise((resolve, reject) => canal.sendToQueue(COLA_SELECCION_SIMULACRO + '.reintentos', mensaje.content,
      { persistent: true, headers: { intento } }, error => error ? reject(error) : resolve()));
  }

  private reintentarAdmin(canal: ConfirmChannel, mensaje: ConsumeMessage, intento: number): Promise<void> {
    const cola = COLA_ENTREGAS_ADMINISTRATIVAS_PDF + '.reintentos';
    return new Promise((resolver, rechazar) => {
      canal.sendToQueue(cola, mensaje.content, { persistent: true, headers: { intento } },
        error => error ? rechazar(error) : resolver());
    });
  }
}
