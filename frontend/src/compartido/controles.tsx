import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';

const trazosAccion = {
  registrar: 'M12 5v14 M5 12h14', buscar: 'm20 20-4.5-4.5 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0Z',
  importar: 'M12 3v12m0 0 4-4m-4 4-4-4 M5 17v4h14v-4', descargar: 'M12 3v12m0 0 4-4m-4 4-4-4 M5 17v4h14v-4',
  editar: 'm15 5 4 4M4 20l4-.8L19.5 7.7a2.1 2.1 0 0 0-3-3L4.8 16.5 4 20Z',
  detalle: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  guardar: 'M5 3h12l4 4v14H3V3h2Zm2 0v6h10V3 M7 21v-8h10v8', cancelar: 'm6 6 12 12M18 6 6 18',
  archivar: 'M3 7h18v14H3z M2 3h20v4H2z M9 12h6',
} as const;
type IconoAccionNombre = keyof typeof trazosAccion;

export function IconoAccion({ nombre }: { nombre: IconoAccionNombre }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
    strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0"><path d={trazosAccion[nombre]} /></svg>;
}

export function Boton({ className = '', icono, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { icono?: IconoAccionNombre }) {
  return <button className={`boton ${className}`} {...props}>{icono && <IconoAccion nombre={icono} />}{children}</button>;
}

export function Campo({ etiqueta, id, type, className = '', ...props }: InputHTMLAttributes<HTMLInputElement> & {
  etiqueta: string; id: string;
}) {
  const entrada = <input id={id} type={type} className={`campo ${className} ${type === 'search' ? 'pl-9' : ''}`} {...props} />;
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-semibold">{etiqueta}</label>
      {type === 'search' ? <span className="campo-buscador"><IconoAccion nombre="buscar" />{entrada}</span> : entrada}
    </div>
  );
}

export function CargaArchivo({ archivo, onChange, etiqueta, aceptar = ['.xlsx'], maxBytes = 5 * 1024 * 1024 }: {
  archivo?: File; onChange: (archivo?: File) => void; etiqueta: string; aceptar?: string[]; maxBytes?: number;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [arrastrando, setArrastrando] = useState(false);
  const validar = (seleccionado?: File) => {
    setError('');
    if (!seleccionado) { onChange(undefined); return; }
    const extension = `.${seleccionado.name.split('.').pop() ?? ''}`.toLocaleLowerCase('es-PE');
    if (!aceptar.some(tipo => tipo.toLocaleLowerCase('es-PE') === extension)) {
      setError(`Selecciona un archivo ${aceptar.join(', ')}.`); onChange(undefined); return;
    }
    if (seleccionado.size <= 0 || seleccionado.size > maxBytes) {
      setError(`El archivo debe pesar entre 1 byte y ${formatearTamano(maxBytes)}.`); onChange(undefined); return;
    }
    onChange(seleccionado);
  };
  const abrir = () => entrada.current?.click();
  return <section aria-label={`${etiqueta} zona de arrastre`} className={`grid gap-3 rounded-lg border-2 border-dashed p-4 transition-colors ${arrastrando ? 'border-blue-600 bg-blue-50' : 'border-slate-300 bg-slate-50'}`}
    onDragOver={e => { e.preventDefault(); setArrastrando(true); }}
    onDragLeave={() => setArrastrando(false)} onDrop={e => { e.preventDefault(); setArrastrando(false); validar(e.dataTransfer.files[0]); }}>
    <input ref={entrada} type="file" className="sr-only" accept={aceptar.join(',')} aria-label={etiqueta}
      onChange={e => { validar(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
    <p className="text-sm text-slate-700">Arrastra el archivo aquí o selecciónalo desde tu dispositivo.</p>
    <div className="flex flex-wrap items-center gap-3">
      <Boton type="button" className="boton-primario" icono="importar" onClick={abrir}>{archivo ? 'Reemplazar archivo' : 'Seleccionar archivo'}</Boton>
      {archivo && <div className="flex min-w-0 items-center gap-2" aria-live="polite">
        <span className="rounded bg-blue-100 px-2 py-1 text-xs font-bold text-blue-900" aria-hidden="true">{archivo.name.split('.').pop()?.toLocaleUpperCase('es-PE') ?? 'ARCHIVO'}</span>
        <span className="min-w-0 break-all text-sm text-slate-800">{archivo.name} · {formatearTamano(archivo.size)}</span>
        <Boton type="button" className="boton-secundario" onClick={() => { validar(undefined); if (entrada.current) entrada.current.value = ''; }}>Quitar</Boton>
      </div>}
    </div>
    {error && <Estado tipo="error">{error}</Estado>}
  </section>;
}

function formatearTamano(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function CampoPassword({ etiqueta, id, ...props }: InputHTMLAttributes<HTMLInputElement> & {
  etiqueta: string; id: string;
}) {
  const [visible, cambiarVisible] = useState(false);
  const accion = visible ? 'Ocultar' : 'Mostrar';
  return <div className="relative">
    <Campo etiqueta={etiqueta} id={id} {...props} type={visible ? 'text' : 'password'} className="campo pr-12" />
    <button type="button" aria-label={`${accion} contraseña: ${etiqueta}`} aria-pressed={visible}
      title={`${accion} contraseña`} onClick={() => cambiarVisible(!visible)}
      className="absolute bottom-0 right-1 inline-flex h-10 w-10 items-center justify-center rounded text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700">
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
        <path strokeLinecap="round" strokeLinejoin="round" d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
        {visible && <path strokeLinecap="round" d="m4 4 16 16" />}
      </svg>
    </button>
  </div>;
}

export function Estado({ tipo = 'info', children }: { tipo?: 'info' | 'error' | 'carga'; children: ReactNode }) {
  return <p className={`estado estado-${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>{children}</p>;
}

export function EtiquetaEstado({ estado }: { estado: string }) {
  const normalizado = estado.trim().toLocaleLowerCase('es-PE');
  const tono = /rechazad[ao]|\berror\b/.test(normalizado) ? 'negativo'
    : /inactivo|archivad[oa]|cerrad[oa]|finalizad[oa]/.test(normalizado) ? 'neutro'
      : /activo|abierto|publicad[oa]|valid|aprob|completad[oa]|disponible|calificad[oa]|definitiv[oa]/.test(normalizado) ? 'positivo'
      : /programad[oa]/.test(normalizado) ? 'programado'
        : /procesando|extrayendo|en extracción/.test(normalizado) ? 'proceso'
          : /pendiente|en revisión|en curso|provisional/.test(normalizado) ? 'aviso' : 'neutro';
  return <span className={`etiqueta-estado etiqueta-estado-${tono}`}>{estado}</span>;
}

export function Ventana({ abierta, titulo, cerrar, children, clase = '', cuerpoDesplazable = false, pie }: {
  abierta: boolean; titulo: string; cerrar: () => void; children: ReactNode; clase?: string;
  cuerpoDesplazable?: boolean; pie?: ReactNode;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const focoAnterior = useRef<HTMLElement | null>(null);
  const cierre = useRef(cerrar);
  cierre.current = cerrar;
  useEffect(() => {
    const elemento = dialogo.current;
    if (!elemento) return;
    if (abierta && !elemento.open) {
      focoAnterior.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      elemento.showModal();
    }
    if (!abierta && elemento.open) {
      elemento.close();
      const anterior = focoAnterior.current;
      focoAnterior.current = null;
      if (anterior?.isConnected && !anterior.matches(':disabled')) anterior.focus();
    }
  }, [abierta]);
  return <dialog ref={dialogo} aria-label={titulo} onCancel={evento => { evento.preventDefault(); cierre.current(); }}
    onClose={() => { cierre.current(); }}
    className={`m-auto max-h-[min(90dvh,48rem)] w-[min(96vw,48rem)] ${cuerpoDesplazable ? 'overflow-hidden' : 'overflow-y-auto'} rounded-xl border border-slate-200 bg-white p-0 shadow-2xl backdrop:bg-slate-950/50 ${clase}`}>
    <div className={cuerpoDesplazable ? 'flex max-h-[min(90dvh,48rem)] min-h-0 flex-col' : 'grid gap-4 p-5'}>
      <header className={cuerpoDesplazable ? 'sticky top-0 z-10 flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 bg-white p-5' : 'flex items-start justify-between gap-4'}><h2 className="text-lg font-bold">{titulo}</h2>
        <button type="button" className="boton boton-secundario" onClick={() => cierre.current()} aria-label={`Cerrar ${titulo}`}>Cerrar</button></header>
      {cuerpoDesplazable ? <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div> : children}
      {pie && <footer className={cuerpoDesplazable ? 'sticky bottom-0 z-10 shrink-0 border-t border-slate-200 bg-white p-4' : ''}>{pie}</footer>}
    </div>
  </dialog>;
}
