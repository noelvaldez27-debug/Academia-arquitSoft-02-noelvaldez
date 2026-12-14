import { PostgresMaterialExtraccionRepository } from './postgres-material-extraccion.repository';

function preparar(estado:string|null,leaseVencido=false){
  const query=jest.fn(async(sql:string)=>{
    if(sql.includes('SELECT estado_extraccion'))return {rows:estado?[{estadoExtraccion:estado,leaseVencido}]:[]};
    return {rows:[]};
  });
  const cliente={query,release:jest.fn()};
  const pool={connect:jest.fn(async()=>cliente),query} as never;
  return {repo:new PostgresMaterialExtraccionRepository(pool),query,cliente};
}

test('CA-BP22 permite reprocesar una versión publicada conservando original, fecha y candidatas hasta guardar el resultado',async()=>{
  const c=preparar('CON_OBSERVACIONES');
  await expect(c.repo.reintentar('11111111-1111-4111-8111-111111111111',{rol:'sede',sedeId:'2'})).resolves.toBe(true);
  const update=String(c.query.mock.calls.find(([sql])=>String(sql).includes("SET estado_extraccion='PENDIENTE'"))?.[0]);
  expect(update).toContain("estado='PUBLICADO'");
  expect(update).not.toContain('creado_en=');expect(update).not.toContain('fecha_publicacion=');expect(update).not.toContain('DELETE FROM candidatas_extraccion_materiales');
  expect(c.query).toHaveBeenCalledWith(expect.stringContaining('ON CONFLICT(material_id)'),['11111111-1111-4111-8111-111111111111']);
  expect(c.query).toHaveBeenCalledWith(expect.stringContaining('sede_id=$2'),['11111111-1111-4111-8111-111111111111',2]);
  expect(c.cliente.release).toHaveBeenCalled();
});

test('CA-BP22 hace idempotente una solicitud ya pendiente y no renueva su outbox',async()=>{
  const c=preparar('PENDIENTE');
  await expect(c.repo.reintentar('11111111-1111-4111-8111-111111111111',{rol:'general'})).resolves.toBe(true);
  expect(c.query.mock.calls.some(([sql])=>String(sql).includes('envios_extraccion_materiales'))).toBe(false);
});

test('CA-BP22 no toma el lease de un worker que ya está procesando ni admite material fuera del alcance',async()=>{
  const procesando=preparar('PROCESANDO');
  await expect(procesando.repo.reintentar('11111111-1111-4111-8111-111111111111',{rol:'general'})).resolves.toBe(false);
  expect(procesando.query.mock.calls.some(([sql])=>String(sql).includes('UPDATE materiales_academicos_semanales'))).toBe(false);
  const ajeno=preparar(null);
  await expect(ajeno.repo.reintentar('11111111-1111-4111-8111-111111111111',{rol:'sede',sedeId:'3'})).resolves.toBe(false);
  expect(ajeno.query).toHaveBeenCalledWith(expect.stringContaining('sede_id=$2'),['11111111-1111-4111-8111-111111111111',3]);
});

test('CA-BP22 solo permite recuperar un procesamiento cuyo lease venció y cambia el token mediante un nuevo claim',async()=>{
  const c=preparar('PROCESANDO',true);
  await expect(c.repo.reintentar('11111111-1111-4111-8111-111111111111',{rol:'general'})).resolves.toBe(true);
  const update=String(c.query.mock.calls.find(([sql])=>String(sql).includes("SET estado_extraccion='PENDIENTE'"))?.[0]);
  expect(update).toContain('extraccion_bloqueada_hasta<=clock_timestamp()');
  expect(c.query).toHaveBeenCalledWith(expect.stringContaining('ON CONFLICT(material_id)'),['11111111-1111-4111-8111-111111111111']);
});

test('CA-BP22 registra la versión del extractor y el instante de resultado completado bajo el token vigente',async()=>{
  const id='11111111-1111-4111-8111-111111111111',token='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const query=jest.fn(async(sql:string)=>({rows:sql.includes('SELECT id FROM materiales_academicos_semanales')?[{id}]:[]}));
  const cliente={query,release:jest.fn()};const pool={connect:jest.fn(async()=>cliente)} as never;
  const repo=new PostgresMaterialExtraccionRepository(pool);
  await repo.guardar(id,token,[],'CON_OBSERVACIONES','requiere revisión','pdf-spatial-2');
  expect(query).toHaveBeenCalledWith(expect.stringContaining('version_extractor=$5'),[id,token,'CON_OBSERVACIONES','requiere revisión','pdf-spatial-2']);
  const update=String(query.mock.calls.find(([sql])=>sql.includes('version_extractor=$5'))?.[0]);
  expect(update).toContain('procesado_exitosamente_en=clock_timestamp()');
  expect(update).toContain('token_extraccion=$2::uuid');expect(cliente.release).toHaveBeenCalled();
});

test('Banco 53 incluye en el detalle el estado persistido de promoción sin ampliar el alcance de sede',async()=>{
  const materialId='11111111-1111-4111-8111-111111111111';
  const query=jest.fn(async(sql:string)=>sql.includes('FROM materiales_academicos_semanales m')
    ?{rows:[{id:materialId,sedeId:'2'}]}
    :{rows:[{id:'22222222-2222-4222-8222-222222222222',materialId,incorporada:true}]});
  const pool={query,connect:jest.fn()} as never;const repo=new PostgresMaterialExtraccionRepository(pool);
  const detalle=await repo.detalle(materialId,{rol:'sede',sedeId:'2'});
  expect(detalle?.candidatas[0].incorporada).toBe(true);
  const consulta=String(query.mock.calls.find(([sql])=>String(sql).includes('incorporaciones_candidatas_materiales'))?.[0]);
  expect(consulta).toContain('i.candidata_id=c.id::text');
  expect(consulta).toContain('c.material_id=$1::uuid');
  expect(query.mock.calls[0][0]).toContain('m.sede_id=$2::integer');
});
