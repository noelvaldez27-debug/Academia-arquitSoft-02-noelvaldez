import { ServicioIASimulado } from './servicio-ia-simulado';

describe('ServicioIASimulado (Adaptador simulado de IA)', () => {
  it('debe generar una pregunta propuesta determinista basada en el curso y texto', async () => {
    const servicioIA = new ServicioIASimulado();
    const textoSeparata = 'Las leyes de Newton describen el movimiento de los cuerpos en física clásica.';
    const curso = 'Física';

    const preguntas = await servicioIA.proponer(textoSeparata, curso);

    expect(preguntas).toHaveLength(1);
    expect(preguntas[0].enunciado).toContain('Física');
    expect(preguntas[0].enunciado).toContain('Las leyes de Newton');
    expect(preguntas[0].alternativas).toHaveLength(5);

    const correctas = preguntas[0].alternativas.filter((a) => a.esCorrecta);
    expect(correctas).toHaveLength(1);
    expect(correctas[0].texto).toBe('Alternativa correcta de Física');
  });

  it('debe generar recomendaciones de refuerzo deterministas para cursos débiles', async () => {
    const servicioIA = new ServicioIASimulado();
    const recomendacion = await servicioIA.recomendar(['Álgebra', 'Geometría']);

    expect(recomendacion).toContain('Álgebra, Geometría');
    expect(recomendacion).toContain('Recomendación de refuerzo simulada');
  });

  it('debe indicar felicitaciones cuando no hay cursos débiles', async () => {
    const servicioIA = new ServicioIASimulado();
    const recomendacion = await servicioIA.recomendar([]);

    expect(recomendacion).toBe('Felicitaciones, mantienes un rendimiento sólido en todos los cursos.');
  });

  it('debe devolver respuestas personalizadas cuando se configuran en el constructor', async () => {
    const preguntasCustom = [
      {
        enunciado: '¿Pregunta fija personalizada?',
        alternativas: [{ texto: 'Opción 1', esCorrecta: true }],
      },
    ];
    const recomendacionCustom = 'Plan de estudio a medida.';

    const servicioIA = new ServicioIASimulado({
      respuestasProponer: preguntasCustom,
      respuestaRecomendar: recomendacionCustom,
    });

    const preguntas = await servicioIA.proponer('cualquier texto', 'Química');
    const recomendacion = await servicioIA.recomendar(['Química']);

    expect(preguntas).toEqual(preguntasCustom);
    expect(recomendacion).toBe(recomendacionCustom);
  });

  it('CA-BP24 simula selección por diversidad de tema y dificultad sin generar preguntas', async () => {
    const ia = new ServicioIASimulado();
    await expect(ia.seleccionarIdentificadores({
      curso: 'Aritmética', temasPlanificados: ['Fracciones', 'Porcentajes'], cantidad: 2,
      candidatas: [
        { referencia: 'ref-1', enunciado: 'Pregunta 1', tema: 'Fracciones', dificultad: 'facil' },
        { referencia: 'ref-2', enunciado: 'Pregunta 2', tema: 'Fracciones', dificultad: 'dificil' },
        { referencia: 'ref-3', enunciado: 'Pregunta 3', tema: 'Porcentajes', dificultad: 'facil' },
      ],
    })).resolves.toEqual(['ref-1', 'ref-3']);
  });

  it('Banco 52 favorece variedad geográfica solo cuando el ámbito está explícitamente disponible', async () => {
    const ia = new ServicioIASimulado();
    await expect(ia.seleccionarIdentificadores({ curso:'Actualidad',temasPlanificados:[],cantidad:3,candidatas:[
      { referencia:'r1',enunciado:'noticia regional',tema:'política',ambito:'REGIONAL',fechaPublicacion:'2026-12-10' },
      { referencia:'r2',enunciado:'noticia nacional',tema:'economía',ambito:'NACIONAL',fechaPublicacion:'2026-12-09' },
      { referencia:'r3',enunciado:'noticia internacional',tema:'ciencia',ambito:'INTERNACIONAL',fechaPublicacion:'2026-12-08' },
      { referencia:'r4',enunciado:'noticia sin clasificar',tema:'deportes',fechaPublicacion:'2026-12-11' },
    ] })).resolves.toEqual(['r1','r2','r3']);
    await expect(ia.seleccionarIdentificadores({ curso:'Actualidad',temasPlanificados:[],cantidad:1,
      candidatas:[{ referencia:'historica',enunciado:'noticia histórica',tema:'historia',fechaPublicacion:'2026-12-01' }] }))
      .resolves.toEqual(['historica']);
  });
});
