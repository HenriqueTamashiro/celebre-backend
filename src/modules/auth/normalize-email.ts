/** " Ana@Empresa.com " → "ana@empresa.com". Usado no cadastro E no login, para casarem. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
