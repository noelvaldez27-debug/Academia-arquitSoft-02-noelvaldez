/** Codifica metadatos de revisión del extractor sin depender de infraestructura. */
export function marcadorExtraccion(dato: Record<string, unknown>): string {
  return `[[EVALUA-REVISION:${Buffer.from(JSON.stringify(dato), 'utf8').toString('base64')}]]`;
}
