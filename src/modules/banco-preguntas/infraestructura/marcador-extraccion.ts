export function marcadorExtraccion(dato: Record<string, unknown>): string {
  return `[[EVALUA-REVISION:${Buffer.from(JSON.stringify(dato), 'utf8').toString('base64')}]]`;
}
