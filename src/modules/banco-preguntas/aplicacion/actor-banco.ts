export interface ActorBanco {
  id: string;
  permiso: 'general' | 'sede' | 'docente' | 'ninguno';
  sedeId?: string | null;
}
