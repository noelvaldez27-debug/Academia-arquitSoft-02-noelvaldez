import { ConfirmChannel } from 'amqplib';
import { Pool } from 'pg';
import { transaccionBanco } from './transaccion-banco';

export const COLA_ENTREGAS_PREGUNTAS = 'banco-preguntas.entrega-confidencial';

export class RabbitmqEntregaPreguntasAdapter {
  constructor(private readonly pool: Pool) {}

  async publicarPendiente(canal: ConfirmChannel): Promise<void> {
    await transaccionBanco(this.pool, async bd => {
      const { rows } = await bd.query<{ entrega_id: string }>(
        `SELECT e.entrega_id FROM envios_entregas_preguntas e
          JOIN entregas_preguntas d ON d.id = e.entrega_id
         WHERE NOT e.publicado AND d.estado = 'RECIBIDA'
         ORDER BY e.actualizado_en, e.entrega_id
         LIMIT 1 FOR UPDATE OF e SKIP LOCKED`,
      );
      if (!rows[0]) return;
      const id = rows[0].entrega_id;
      await new Promise<void>((resolver, rechazar) => {
        canal.sendToQueue(COLA_ENTREGAS_PREGUNTAS, Buffer.from(JSON.stringify({ entregaId: id })),
          { persistent: true, contentType: 'application/json' }, error => error ? rechazar(error) : resolver());
      });
      await bd.query(
        `UPDATE envios_entregas_preguntas SET publicado = true, intentos = intentos + 1,
           actualizado_en = CURRENT_TIMESTAMP WHERE entrega_id = $1`, [id],
      );
    });
  }
}
