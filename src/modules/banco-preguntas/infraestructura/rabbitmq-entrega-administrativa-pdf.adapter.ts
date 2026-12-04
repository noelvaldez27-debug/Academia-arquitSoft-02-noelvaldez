import type { ConfirmChannel } from 'amqplib';
import type { Pool } from 'pg';
import { transaccionBanco } from './transaccion-banco';

export const COLA_ENTREGAS_ADMINISTRATIVAS_PDF = 'banco-preguntas.entrega-administrativa-pdf';

/** Publica solo el UUID; documento, hash y datos personales no viajan por RabbitMQ. */
export class RabbitmqEntregaAdministrativaPdfAdapter {
  constructor(private readonly pool: Pool) {}

  async publicarPendiente(canal: ConfirmChannel): Promise<void> {
    await transaccionBanco(this.pool, async bd => {
      const { rows } = await bd.query<{ entrega_id: string; intentos: number }>(
        `SELECT e.entrega_id, e.intentos FROM envios_entregas_administrativas_pdf e
           JOIN entregas_administrativas_pdf d ON d.id = e.entrega_id
          WHERE NOT e.publicado AND d.estado = 'RECIBIDA'
          ORDER BY e.actualizado_en, e.entrega_id LIMIT 1 FOR UPDATE OF e SKIP LOCKED`,
      );
      if (!rows[0]) return;
      const { entrega_id: id, intentos } = rows[0];
      await new Promise<void>((resolver, rechazar) => {
        canal.sendToQueue(COLA_ENTREGAS_ADMINISTRATIVAS_PDF, Buffer.from(JSON.stringify({ entregaId: id })),
          { persistent: true, contentType: 'application/json', headers: { intento: 0 } },
          error => error ? rechazar(error) : resolver());
      });
      await bd.query(`UPDATE envios_entregas_administrativas_pdf SET publicado = true,
        intentos = $2, actualizado_en = CURRENT_TIMESTAMP WHERE entrega_id = $1`, [id, intentos + 1]);
    });
  }
}
