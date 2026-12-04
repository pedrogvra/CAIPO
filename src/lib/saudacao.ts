export function saudacaoPorNome(nome: string): string {
  return nome.trim().toLocaleLowerCase('pt-BR').endsWith('a') ? 'Seja bem-vinda,' : 'Seja bem-vindo,';
}
