import { ChannelModel, ConfirmChannel, ConsumeMessage } from 'amqplib';
import { setTimeout as esperar } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';

const cola = 'examen.finalizado';
const fallos = cola + '.fallos';
const maxReintentos = 3;

function percentil95(valores: number[]): number | null {
  if (!valores.length) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  return Number(ordenados[Math.ceil(ordenados.length * 0.95) - 1].toFixed(2));
}

function examenId(mensaje: ConsumeMessage): string | null {
  try {
    const evento = JSON.parse(mensaje.content.toString());
    return evento?.tipo === 'ExamenFinalizado' && typeof evento.examenId === 'string' &&
      /^[A-Za-z0-9_-]{1,80}$/.test(evento.examenId) ? evento.examenId : null;
  } catch {
    return null;
  }
}

export class ResultadoWorker {
  private readonly instrumentar = process.env.EVALUA_PERF_INSTRUMENTACION === '1';
  private readonly esperaColaMs: number[] = [];
  private readonly procesamientoMs: number[] = [];
  private mensajesEnCurso = 0;
  private listosPrincipal: number | null = null;
  private listosFallos: number | null = null;
  constructor(
    private readonly conectar: () => Promise<ChannelModel>,
    private readonly procesar: (id: string) => Promise<void>,
    private readonly informar: (mensaje: string, id?: string) => void,
    private readonly pausa: (ms: number) => Promise<unknown> = esperar,
  ) {}

  async ejecutar(): Promise<never> {
    for (;;) {
      try {
        await this.consumirSesion();
      } catch {
        this.informar('Conexión del worker de resultados interrumpida.');
      }
      await this.pausa(1000);
    }
  }

  async consumirSesion(): Promise<void> {
    const conexion = await this.conectar();
    let terminar!: () => void;
    const fin = new Promise<void>(resolver => { terminar = resolver; });
    conexion.on('error', terminar);
    conexion.once('close', terminar);
    let muestreador: NodeJS.Timeout | undefined;
    try {
      const canal = await conexion.createConfirmChannel();
      canal.on('error', terminar);
      canal.once('close', terminar);
      // La cola principal ya existe con esta configuración en Rendición.
      await canal.assertQueue(cola, { durable: true });
      await canal.assertQueue(fallos, { durable: true });
      await canal.prefetch(8);
      muestreador = this.instrumentar ? setInterval(() => {
        void this.muestrearColas(canal);
      }, 1000) : undefined;
      muestreador?.unref();
      await canal.consume(cola, mensaje => {
        if (!mensaje) terminar();
        else void this.consumir(canal, mensaje).catch(terminar);
      });
      await fin;
    } finally {
      if (muestreador) clearInterval(muestreador);
      // Al cerrar la conexión el broker recupera las entregas aún sin confirmar.
      await conexion.close().catch(() => undefined);
    }
  }

  async consumir(canal: ConfirmChannel, mensaje: ConsumeMessage): Promise<void> {
    const inicio = performance.now();
    const encolado = mensaje.properties.headers?.evaluaEncoladoEnMs;
    const espera = this.instrumentar && typeof encolado === 'number' && Number.isFinite(encolado)
      ? Math.max(0, Date.now() - encolado) : null;
    if (this.instrumentar) this.mensajesEnCurso += 1;
    try {
      await this.procesarMensaje(canal, mensaje);
    } finally {
      if (this.instrumentar) {
        this.mensajesEnCurso -= 1;
        if (espera !== null) this.esperaColaMs.push(espera);
        this.procesamientoMs.push(performance.now() - inicio);
      }
    }
  }

  private async procesarMensaje(canal: ConfirmChannel, mensaje: ConsumeMessage): Promise<void> {
    const id = examenId(mensaje);
    const intento: unknown = mensaje.properties.headers?.intento ?? 0;
    if (!id || typeof intento !== 'number' || !Number.isInteger(intento) || intento < 0 || intento > maxReintentos) {
      this.informar('Evento de examen inválido.');
      await this.republicar(canal, mensaje, fallos, maxReintentos);
      canal.ack(mensaje);
      return;
    }
    try {
      await this.procesar(id);
    } catch {
      this.informar('No se pudo procesar un examen finalizado.', id);
      const agotado = intento === maxReintentos;
      if (!agotado) await this.pausa(1000 * (intento + 1));
      await this.republicar(canal, mensaje, agotado ? fallos : cola, agotado ? intento : intento + 1);
    }
    canal.ack(mensaje);
  }

  private republicar(canal: ConfirmChannel, mensaje: ConsumeMessage, destino: string, intento: number): Promise<void> {
    return new Promise((resolver, rechazar) => {
      const headers = this.instrumentar
        ? { intento, evaluaEncoladoEnMs: Date.now() }
        : { intento };
      canal.sendToQueue(destino, mensaje.content, {
        persistent: true, contentType: 'application/json', messageId: mensaje.properties.messageId, headers,
      }, error => error ? rechazar(error) : resolver());
    });
  }

  private async muestrearColas(canal: ConfirmChannel): Promise<void> {
    try {
      const [principal, colaFallos] = await Promise.all([canal.checkQueue(cola), canal.checkQueue(fallos)]);
      this.listosPrincipal = principal.messageCount;
      this.listosFallos = colaFallos.messageCount;
    } catch {
      this.listosPrincipal = null;
      this.listosFallos = null;
    }
    const datos = {
      tipo: 'EVALUA_PERF_RESULTADOS',
      instante: new Date().toISOString(),
      principalListos: this.listosPrincipal,
      fallosListos: this.listosFallos,
      mensajesEnProceso: this.mensajesEnCurso,
      esperaColaP95Ms: percentil95(this.esperaColaMs),
      procesamientoP95Ms: percentil95(this.procesamientoMs),
      procesados: this.procesamientoMs.length,
    };
    this.esperaColaMs.length = 0;
    this.procesamientoMs.length = 0;
    console.info(JSON.stringify(datos));
  }
}
