import { GestionarPreguntasActualidadUseCase } from './gestionar-preguntas-actualidad.use-case';
import { PreguntaActualidadRepository } from './pregunta-actualidad.port';

function preparar(publicado = false, sedeId = '3',esDemostracion=false,demoHabilitado=false) {
  const repo: jest.Mocked<PreguntaActualidadRepository> = {
    contextoSimulacro: jest.fn().mockResolvedValue({ sedeId, publicado, esDemostracion }),
    registrarPreguntaActualidad: jest.fn(),
    listarPreguntasActualidad: jest.fn().mockResolvedValue([]),
    clasificarPreguntaActualidad: jest.fn(),
    guardarSeleccionActualidad: jest.fn(),
  };
  return { repo, caso: new GestionarPreguntasActualidadUseCase(repo, () => 'actualidad-sintetica',
    () => new Date('2026-11-25T12:00:00Z'),demoHabilitado) };
}

const datos = {
  enunciado: 'Pregunta sintética de actualidad',
  alternativas: { A: '1', B: '2', C: '3', D: '4', E: '5' },
  correcta: 'B' as const,
  fuenteUrl: 'https://example.test/noticia',
  publicadaEn: new Date('2026-11-20T12:00:00Z'),
  sustento: 'Referencia sintética ficticia.',
};

test('registra contenido reutilizado en categoría independiente y deriva la sede del simulacro', async () => {
  const { caso, repo } = preparar();
  await expect(caso.registrar({ id: 'as', permiso: 'sede', sedeId:'3' }, 'simulacro', datos))
    .resolves.toMatchObject({ id: 'actualidad-sintetica', categoriaId: 'actualidad', sedeId: '3', estado: 'VALIDADA' });
  expect(repo.registrarPreguntaActualidad).toHaveBeenCalledWith(expect.objectContaining({
    sedeId: '3', correcta: 'B', consultadaEn: new Date('2026-11-25T12:00:00Z'),
  }), 'as', false);
});

test('solo el AS de un borrador marcado y con opt-in registra Actualidad demo atribuida al actor',async()=>{
  const {caso,repo}=preparar(false,'3',true,true);
  await expect(caso.registrarDemostracion({id:'as-central',permiso:'sede',sedeId:'3'},'demo-02',datos))
    .resolves.toMatchObject({esDemostracion:true,sedeId:'3',estado:'VALIDADA'});
  expect(repo.registrarPreguntaActualidad).toHaveBeenCalledWith(expect.objectContaining({sedeId:'3'}),'as-central',true);
  const ordinario=preparar(false,'3',false,true);
  await expect(ordinario.caso.registrarDemostracion({id:'as-central',permiso:'sede',sedeId:'3'},'ordinary',datos))
    .rejects.toMatchObject({tipo:'conflicto'});
  const deshabilitado=preparar(false,'3',true,false);
  await expect(deshabilitado.caso.registrarDemostracion({id:'as-central',permiso:'sede',sedeId:'3'},'demo-02',datos))
    .rejects.toMatchObject({tipo:'acceso'});
});

test('aísla administrador de sede, consulta solo su sede y permite selección parcial hasta cinco', async () => {
  const { caso, repo } = preparar(false, '3');
  await expect(caso.listar({ id: 'as', permiso: 'sede', sedeId: '4' }, 'simulacro'))
    .rejects.toMatchObject({ tipo: 'no-encontrado' });
  await caso.listar({ id: 'as', permiso: 'sede', sedeId: '3' }, 'simulacro');
  expect(repo.listarPreguntasActualidad).toHaveBeenCalledWith('3');
  await caso.seleccionar({ id: 'as', permiso: 'sede', sedeId: '3' }, 'simulacro', ['q1','q2']);
  expect(repo.guardarSeleccionActualidad).toHaveBeenCalledWith('simulacro', '3', ['q1','q2']);
});

test('administrador general supervisa Actualidad en lectura y no puede registrar ni cambiar selecciones', async () => {
  const { caso, repo } = preparar(false, '3');
  const ag = { id: 'ag', permiso: 'general' as const };
  await expect(caso.listar(ag, 'simulacro')).resolves.toMatchObject({ categoriaId: 'actualidad' });
  await expect(caso.registrar(ag, 'simulacro', datos)).rejects.toMatchObject({ tipo: 'acceso' });
  await expect(caso.seleccionar(ag, 'simulacro', ['q1'])).rejects.toMatchObject({ tipo: 'acceso' });
  expect(repo.registrarPreguntaActualidad).not.toHaveBeenCalled();
  expect(repo.guardarSeleccionActualidad).not.toHaveBeenCalled();
});

test('solo AS de la sede del borrador puede clasificar explícitamente una pregunta y AG conserva lectura', async () => {
  const { caso, repo } = preparar(false, '4');
  await expect(caso.clasificar({ id:'as', permiso:'sede', sedeId:'4' }, 'q1', 'NACIONAL'))
    .resolves.toEqual({ preguntaId:'q1', ambito:'NACIONAL' });
  expect(repo.clasificarPreguntaActualidad).toHaveBeenCalledWith('4','q1','NACIONAL');
  await expect(caso.clasificar({ id:'ag', permiso:'general' }, 'q1', 'REGIONAL'))
    .rejects.toMatchObject({ tipo:'acceso' });
  await expect(caso.clasificar({ id:'as', permiso:'sede', sedeId:'5' }, 'q1', 'REGIONAL'))
    .resolves.toBeDefined();
  await expect(caso.clasificar({ id:'as', permiso:'sede', sedeId:'4' }, 'q1', 'LOCAL'))
    .rejects.toMatchObject({ tipo:'validacion' });
});

test('rechaza publicación congelada, roles no administrativos, claves faltantes y más de cinco selecciones', async () => {
  const congelado = preparar(true);
  await expect(congelado.caso.seleccionar({ id: 'as', permiso: 'sede', sedeId: '3' }, 'simulacro', []))
    .rejects.toMatchObject({ tipo: 'conflicto' });
  const { caso } = preparar();
  await expect(caso.listar({ id: 'd', permiso: 'docente' }, 'simulacro')).rejects.toMatchObject({ tipo: 'acceso' });
  await expect(caso.registrar({ id: 'as', permiso: 'sede', sedeId: '3' }, 'simulacro', { ...datos,
    alternativas: { A: '', B: '2', C: '3', D: '4', E: '5' } })).rejects.toMatchObject({ tipo: 'validacion' });
  await expect(caso.seleccionar({ id: 'as', permiso: 'sede', sedeId: '3' }, 'simulacro', ['1','2','3','4','5','6']))
    .rejects.toMatchObject({ tipo: 'validacion' });
  await expect(caso.seleccionar({ id: 'as', permiso: 'sede', sedeId: '3' }, 'simulacro', ['1','1']))
    .rejects.toMatchObject({ tipo: 'validacion' });
});
