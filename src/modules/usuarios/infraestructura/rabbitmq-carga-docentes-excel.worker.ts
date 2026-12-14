import { setTimeout as esperar } from 'node:timers/promises';
import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import type { Pool } from 'pg';
import { crearConexionRabbitMQ } from '../../../compartido/infraestructura';
import type { CargaDocentesExcelUseCase } from '../aplicacion/carga-docentes-excel.use-case';
import type { PersistenciaCargaDocentesExcel } from '../aplicacion/carga-docentes-excel.port';

const COLA='usuarios.carga-docentes-excel', REINTENTOS=COLA+'.reintentos', FALLIDOS=COLA+'.fallidos', MAX=3;
export class RabbitmqCargaDocentesExcelWorker {
  constructor(private readonly pool:Pool,private readonly repo:PersistenciaCargaDocentesExcel,private readonly uc:CargaDocentesExcelUseCase){}
  async ejecutar():Promise<never>{for(;;){try{await this.conectar();}catch{console.error('Conexión del consumidor de cargas docentes interrumpida.');}await esperar(2000,undefined,{ref:false});}}
  private async conectar(){const conn=await crearConexionRabbitMQ();let abierta=true;conn.on('error',()=>{});conn.once('close',()=>{abierta=false;});try{const ch=await conn.createConfirmChannel();ch.on('error',()=>{abierta=false;});ch.once('close',()=>{abierta=false;});await ch.assertQueue(FALLIDOS,{durable:true});await ch.assertQueue(COLA,{durable:true,deadLetterExchange:'',deadLetterRoutingKey:FALLIDOS});await ch.assertQueue(REINTENTOS,{durable:true,messageTtl:120000,deadLetterExchange:'',deadLetterRoutingKey:COLA});await ch.prefetch(1);await ch.consume(COLA,m=>{if(!m){abierta=false;return;}void this.consumir(ch,m);});while(abierta){try{for(const id of await this.repo.listarEnviosPendientes()){await this.enviar(ch,COLA,id);await this.repo.marcarPublicado(id);}}catch{console.error('No se pudieron publicar cargas docentes pendientes.');}await esperar(1000);}}finally{await conn.close().catch(()=>{});}}
  private enviar(ch:ConfirmChannel,cola:string,id:string,intento=0){return new Promise<void>((ok,no)=>ch.sendToQueue(cola,Buffer.from(JSON.stringify({id})),{persistent:true,headers:{intento}},e=>e?no(e):ok()));}
  private async consumir(ch:ConfirmChannel,m:ConsumeMessage){let id:string|undefined;const intento=Number(m.properties.headers?.intento??0);try{const x=JSON.parse(m.content.toString()) as {id?:unknown};if(typeof x?.id!=='string'||!/^[a-f0-9-]{36}$/i.test(x.id)){ch.nack(m,false,false);return;}id=x.id;await this.uc.procesar(id);ch.ack(m);}catch{if(intento<MAX){if(id)await this.enviar(ch,REINTENTOS,id,intento+1);ch.ack(m);return;}if(id)await this.repo.completar(id,'FALLIDA');ch.nack(m,false,false);}}
}
