import { useEffect, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';

export function Boton({ className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`boton ${className}`} {...props} />;
}

export function Campo({ etiqueta, id, ...props }: InputHTMLAttributes<HTMLInputElement> & {
  etiqueta: string; id: string;
}) {
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-semibold">{etiqueta}</label>
      <input id={id} className="campo" {...props} />
    </div>
  );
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
