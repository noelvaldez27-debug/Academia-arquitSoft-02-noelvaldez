import { ServicioIAGemini } from './servicio-ia-gemini';

test('ADR-011 usa la parte multimodal con transporte simulado', async () => {
  const solicitar = jest.fn().mockResolvedValue(new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: 'Lección sintética' }] } }],
  })));
  const servicio = new ServicioIAGemini('clave-sintetica', 'modelo-simulado', solicitar);
  await expect(servicio.leerAdjunto({ mime: 'image/png', contenido: new Uint8Array([1, 2]) }))
    .resolves.toBe('Lección sintética');
  const [url, opciones] = solicitar.mock.calls[0];
  expect(url).toMatch(/modelo-simulado:generateContent$/);
  expect(JSON.parse(opciones.body).contents[0].parts[1]).toEqual({
    inlineData: { mimeType: 'image/png', data: 'AQI=' },
  });
});

test('CA-BP24 bloquea selección externa por defecto sin realizar solicitudes', async () => {
  const solicitar = jest.fn();
  const servicio = new ServicioIAGemini('clave-sintetica', 'modelo-simulado', solicitar);
  await expect(servicio.seleccionarIdentificadores({ curso:'Aritmética',temasPlanificados:['Fracciones'],cantidad:1,
    candidatas:[{referencia:'ref-sintetica',enunciado:'Pregunta ficticia',tema:'Fracciones'}] }))
    .rejects.toThrow('no está autorizada');
  expect(solicitar).not.toHaveBeenCalled();
});

test('CA-BP24 prepara el contrato de IDs con transporte simulado y no incluye claves ni alternativas', async () => {
  const solicitar = jest.fn().mockResolvedValue(new Response(JSON.stringify({
    candidates:[{content:{parts:[{text:'{"identificadores":["ref-sintetica"]}'}]}}],
  })));
  const servicio = new ServicioIAGemini('clave-sintetica','modelo-simulado',solicitar,true);
  await expect(servicio.seleccionarIdentificadores({curso:'Aritmética',temasPlanificados:['Fracciones'],cantidad:1,
    candidatas:[{referencia:'ref-sintetica',enunciado:'Pregunta ficticia',tema:'Fracciones'}]}))
    .resolves.toEqual(['ref-sintetica']);
  const cuerpo=JSON.parse(solicitar.mock.calls[0][1].body) as {contents:Array<{parts:Array<{text:string}>}>};
  const payload=JSON.parse(cuerpo.contents[0].parts[0].text.split('\n').at(-1)!) as {
    candidatas:Array<Record<string,unknown>>;
  };
  expect(payload.candidatas[0].enunciado).toBe('Pregunta ficticia');
  expect(Object.keys(payload.candidatas[0]).sort()).toEqual(['enunciado','referencia','tema']);
});
