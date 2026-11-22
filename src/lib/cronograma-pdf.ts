import { PDFDocument, rgb, type PDFFont, type PDFPage, type PDFImage } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { chaveMateria, diasVisiveisCronograma } from '@/lib/cronograma-form';
import type { CronogramaCompleto, Materia } from '@/types/cronograma';

export interface OpcoesCronogramaPdf { orientacao: 'vertical' | 'horizontal'; decorado: boolean }
export interface RecursosCronogramaPdf {
  fonte: Uint8Array;
  fonteNegrito: Uint8Array;
  logo?: Uint8Array;
  florAmarela?: Uint8Array;
  florAzul?: Uint8Array;
}

const DIAS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
const TIPOS: Record<string, string> = { estudo: 'Estudo', revisao: 'Revisão', pausa: 'Pausa', atividade_fixa: 'Atividade fixa' };
const cores = { azul: '#1E55A8', escuro: '#091541', amarelo: '#FFDE68', papel: '#F4F7FA', cinza: '#526078' };

function cor(hex: string) {
  const valor = /^#[0-9a-f]{6}$/i.test(hex) ? hex : cores.azul;
  return rgb(parseInt(valor.slice(1, 3), 16) / 255, parseInt(valor.slice(3, 5), 16) / 255, parseInt(valor.slice(5, 7), 16) / 255);
}

/** Word wrap also handles long names without spaces; no text is clipped to fit. */
export function quebrarTextoPdf(texto: string, fonte: PDFFont, tamanho: number, largura: number): string[] {
  const linhas: string[] = [];
  for (const paragrafo of texto.split('\n')) {
    let linha = '';
    for (const palavra of paragrafo.split(/\s+/).filter(Boolean)) {
      const candidata = linha ? `${linha} ${palavra}` : palavra;
      if (fonte.widthOfTextAtSize(candidata, tamanho) <= largura) { linha = candidata; continue; }
      if (linha) { linhas.push(linha); linha = ''; }
      for (const letra of palavra) {
        if (linha && fonte.widthOfTextAtSize(linha + letra, tamanho) > largura) { linhas.push(linha); linha = ''; }
        linha += letra;
      }
    }
    linhas.push(linha);
  }
  return linhas.length ? linhas : [''];
}

interface CartaoPdf { linhas: string[]; horario: string; tipo: string; cor: string }
interface ColunaPdf { dia: number; cartoes: CartaoPdf[]; indice: number; linha: number }

/** Pure PDF generation: receives only the schedule already loaded by the authenticated page. */
export async function gerarCronogramaPdf(cronograma: CronogramaCompleto, materias: Materia[], opcoes: OpcoesCronogramaPdf, recursos: RecursosCronogramaPdf): Promise<Uint8Array> {
  if (!['vertical', 'horizontal'].includes(opcoes.orientacao) || typeof opcoes.decorado !== 'boolean') throw new Error('Escolha um formato de PDF válido.');
  const horario = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!cronograma || typeof cronograma.nome !== 'string' || cronograma.nome.length > 300 || !Array.isArray(cronograma.sessoes)
    || cronograma.sessoes.some(s => typeof s.materia !== 'string' || !Number.isInteger(s.dia_semana) || s.dia_semana < 0 || s.dia_semana > 6 || !horario.test(s.horario_inicio) || !horario.test(s.horario_fim))) {
    throw new Error('Não foi possível ler o cronograma para exportação. Recarregue a página e tente novamente.');
  }
  if (!recursos.logo) throw new Error('Não foi possível carregar a logo do PDF. Tente novamente.');
  if (opcoes.decorado && (!recursos.florAmarela || !recursos.florAzul)) throw new Error('Não foi possível carregar os elementos decorativos. Tente novamente.');
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const fonte = await pdf.embedFont(recursos.fonte, { subset: true });
  const negrito = await pdf.embedFont(recursos.fonteNegrito, { subset: true });
  const caracteresNegrito = new Set(negrito.getCharacterSet());
  const caracteres = new Set(fonte.getCharacterSet().filter(c => caracteresNegrito.has(c)));
  const texto = (valor: string) => Array.from(valor.normalize('NFC').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ')).map(c => c === '\n' || caracteres.has(c.codePointAt(0)!) ? c : '?').join('');
  const decorado = opcoes.decorado;
  const imagens: { logo?: PDFImage; amarela?: PDFImage; azul?: PDFImage } = {};
  imagens.logo = await pdf.embedPng(recursos.logo);
  if (decorado) {
    imagens.amarela = await pdf.embedPng(recursos.florAmarela!);
    imagens.azul = await pdf.embedPng(recursos.florAzul!);
  }
  const horizontal = opcoes.orientacao === 'horizontal';
  const [largura, altura] = horizontal ? [841.89, 595.28] : [595.28, 841.89];
  const margem = 30, espaco = 9, rodape = 42;
  const tamanho = horizontal ? 8.5 : 9.5, entrelinha = tamanho * 1.5;
  const dias = diasVisiveisCronograma(cronograma.dias_disponiveis, cronograma.sessoes);
  const quantidadeColunas = Math.min(horizontal ? 7 : 4, dias.length);
  const larguraColuna = (largura - margem * 2 - espaco * (quantidadeColunas - 1)) / quantidadeColunas;
  const larguraTexto = larguraColuna - 20;
  const nome = cronograma.nome.replace(/\s+/g, ' ').trim() || 'Meu cronograma';
  const titulo = quebrarTextoPdf(texto(nome), negrito, 18, largura - margem * 2 - (decorado ? 125 : 0));
  const topo = altura - 88 - titulo.length * 25;
  const alturaUtil = topo - rodape;
  const cabecalhoDia = 34, minimoCartao = 49;
  if (alturaUtil < cabecalhoDia + minimoCartao + 20) throw new Error('O título é muito extenso para este formato de PDF. Reduza o nome do cronograma e tente novamente.');
  let pagina: PDFPage;
  let y: number;
  const escrever = (valor: string, x: number, baseline: number, size = tamanho, bold = false, tinta = cores.escuro) => {
    pagina.drawText(valor, { x, y: baseline, size, font: bold ? negrito : fonte, color: cor(tinta) });
  };
  const novaPagina = () => {
    pagina = pdf.addPage([largura, altura]);
    if (decorado) {
      pagina.drawRectangle({ x: 0, y: 0, width: largura, height: altura, color: cor(cores.escuro) });
      const wAmarela = 150, hAmarela = wAmarela * imagens.amarela!.height / imagens.amarela!.width;
      pagina.drawImage(imagens.amarela!, { x: largura - wAmarela, y: altura - hAmarela, width: wAmarela, height: hAmarela });
      const wAzul = 160, hAzul = wAzul * imagens.azul!.height / imagens.azul!.width;
      pagina.drawImage(imagens.azul!, { x: largura - wAzul, y: 0, width: wAzul, height: hAzul });
    }
    pagina.drawImage(imagens.logo!, { x: margem, y: altura - 44, width: 93, height: 93 * imagens.logo!.height / imagens.logo!.width });
    escrever('CRONOGRAMA SEMANAL', margem, altura - 66, 9, true, decorado ? '#E1EAF9' : cores.cinza);
    titulo.forEach((linha, i) => escrever(linha, margem, altura - 91 - i * 25, 18, true, decorado ? cores.amarelo : cores.escuro));
    y = topo;
  };
  const coresMaterias = new Map(materias.map(m => [chaveMateria(m.nome), m.cor]));
  const colunas: ColunaPdf[] = dias.map(dia => ({
    dia, indice: 0, linha: 0,
    cartoes: cronograma.sessoes.filter(s => s.dia_semana === dia).slice().sort((a, b) => a.horario_inicio.localeCompare(b.horario_inicio) || a.horario_fim.localeCompare(b.horario_fim) || a.materia.localeCompare(b.materia) || a.id.localeCompare(b.id)).map(s => ({
      linhas: quebrarTextoPdf(texto(s.materia), negrito, tamanho, larguraTexto),
      horario: `${s.horario_inicio} - ${s.horario_fim}`,
      tipo: TIPOS[s.tipo ?? 'estudo'] ?? 'Estudo',
      cor: s.tipo === 'atividade_fixa' ? '#5395CF' : s.tipo === 'revisao' ? '#0C3067' : s.tipo === 'pausa' ? '#768397' : coresMaterias.get(chaveMateria(s.materia)) ?? cores.azul,
    })),
  }));
  for (const coluna of colunas) if (!coluna.cartoes.length) coluna.cartoes.push({ linhas: ['Sem sessões', 'planejadas.'], horario: '', tipo: 'Dia livre', cor: cores.cinza });
  const alturaRestante = (coluna: ColunaPdf) => coluna.cartoes.slice(coluna.indice).reduce((total, cartao, index) => total + Math.max(minimoCartao, (cartao.linhas.length - (index === 0 ? coluna.linha : 0)) * entrelinha + 34) + 7, 0);
  novaPagina();
  for (let grupo = 0; grupo < colunas.length; grupo += quantidadeColunas) {
    const faixa = colunas.slice(grupo, grupo + quantidadeColunas);
    let continuacao = false;
    do {
      const progressoAnterior = faixa.map(coluna => `${coluna.indice}:${coluna.linha}`).join('|');
      const natural = cabecalhoDia + Math.max(...faixa.map(alturaRestante)) + 10;
      if (y! - rodape < Math.min(natural, alturaUtil)) novaPagina();
      const alturaFaixa = Math.min(natural, y! - rodape);
      faixa.forEach((coluna, i) => {
        const x = margem + i * (larguraColuna + espaco);
        pagina.drawRectangle({ x, y: y! - alturaFaixa, width: larguraColuna, height: alturaFaixa, color: cor(decorado ? cores.papel : '#FFFFFF'), borderColor: cor('#CCD3DF'), borderWidth: .6 });
        pagina.drawRectangle({ x, y: y! - cabecalhoDia, width: larguraColuna, height: cabecalhoDia, color: cor(decorado ? cores.azul : '#FFFFFF'), borderColor: cor(decorado ? cores.azul : '#CCD3DF'), borderWidth: .6 });
        escrever(DIAS[coluna.dia], x + 8, y! - 15, horizontal ? 9 : 10, true, decorado ? '#FFFFFF' : cores.escuro);
        escrever(continuacao ? 'Continuação' : cronograma.dias_disponiveis?.includes(coluna.dia) ? 'Dia de estudo' : 'Compromissos', x + 8, y! - 27, 7, false, decorado ? '#E1EAF9' : cores.cinza);
        let cursor = y! - cabecalhoDia - 8;
        while (coluna.indice < coluna.cartoes.length) {
          const cartao = coluna.cartoes[coluna.indice];
          const disponivel = cursor - (y! - alturaFaixa) - 8;
          if (disponivel < minimoCartao) break;
          const quantidade = Math.min(cartao.linhas.length - coluna.linha, Math.floor((disponivel - 34) / entrelinha));
          if (quantidade < 1) break;
          const alturaCartao = Math.max(minimoCartao, quantidade * entrelinha + 34);
          pagina.drawRectangle({ x: x + 6, y: cursor - alturaCartao, width: larguraColuna - 12, height: alturaCartao, color: cor('#FFFFFF'), borderColor: cor(decorado ? '#D8DFEB' : '#AAB2C0'), borderWidth: .5 });
          if (decorado) pagina.drawRectangle({ x: x + 6, y: cursor - alturaCartao, width: 3, height: alturaCartao, color: cor(cartao.cor) });
          escrever(cartao.horario, x + 11, cursor - 12, 7.5, false, cores.cinza);
          cartao.linhas.slice(coluna.linha, coluna.linha + quantidade).forEach((linha, j) => escrever(linha, x + 11, cursor - 25 - j * entrelinha, tamanho, true));
          escrever(cartao.tipo, x + 11, cursor - alturaCartao + 8, 7, false, cores.cinza);
          coluna.linha += quantidade;
          if (coluna.linha === cartao.linhas.length) { coluna.indice++; coluna.linha = 0; }
          cursor -= alturaCartao + 7;
        }
      });
      y! -= alturaFaixa + 16;
      if (faixa.some(coluna => coluna.indice < coluna.cartoes.length) && faixa.map(coluna => `${coluna.indice}:${coluna.linha}`).join('|') === progressoAnterior) {
        throw new Error('Não foi possível distribuir as sessões neste formato. Tente a outra orientação.');
      }
      continuacao = true;
    } while (faixa.some(coluna => coluna.indice < coluna.cartoes.length));
  }
  const paginas = pdf.getPages();
  paginas.forEach((p, i) => {
    p.drawText('Caipo · Seu amigo nas horas de estudo!', { x: margem, y: 21, size: 7, font: fonte, color: cor(decorado ? '#E1EAF9' : cores.cinza) });
    p.drawText(`${i + 1} / ${paginas.length}`, { x: largura - margem - 40, y: 21, size: 8, font: fonte, color: cor(decorado ? '#FFFFFF' : cores.escuro) });
  });
  pdf.setTitle(texto(nome));
  pdf.setAuthor('Caipo');
  pdf.setSubject('Cronograma semanal de estudos');
  return pdf.save();
}

async function buscarArquivo(path: string): Promise<Uint8Array> {
  const response = await fetch(path);
  if (!response.ok) throw new Error('Não foi possível carregar os recursos do PDF. Verifique sua conexão e tente novamente.');
  return new Uint8Array(await response.arrayBuffer());
}

async function svgEmPng(path: string): Promise<Uint8Array> {
  const bytes = await buscarArquivo(path);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/svg+xml' }));
  try {
    const imagem = new Image();
    imagem.src = url;
    await imagem.decode();
    const canvas = document.createElement('canvas');
    canvas.width = imagem.naturalWidth * 3;
    canvas.height = imagem.naturalHeight * 3;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Não foi possível preparar as imagens do PDF.');
    context.drawImage(imagem, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Não foi possível preparar o PDF.')), 'image/png'));
    return new Uint8Array(await png.arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}

export async function baixarCronogramaPdf(cronograma: CronogramaCompleto, materias: Materia[], opcoes: OpcoesCronogramaPdf): Promise<void> {
  const [fonte, fonteNegrito, logo] = await Promise.all([buscarArquivo('/fonts/Poppins-Regular.ttf'), buscarArquivo('/fonts/Poppins-SemiBold.ttf'), svgEmPng(opcoes.decorado ? '/dashboard/logo.svg' : '/pdf/logo-caipo-monocromatica.svg')]);
  const recursos: RecursosCronogramaPdf = { fonte, fonteNegrito, logo };
  if (opcoes.decorado) {
    const [florAmarela, florAzul] = await Promise.all([svgEmPng('/auth/yellow-decoration.svg'), svgEmPng('/auth/blue-decoration.svg')]);
    Object.assign(recursos, { florAmarela, florAzul });
  }
  const bytes = await gerarCronogramaPdf(cronograma, materias, opcoes, recursos);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  const nome = cronograma.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'cronograma';
  link.download = `caipo-${nome}-${opcoes.orientacao}.pdf`;
  document.body.appendChild(link);
  try { link.click(); } finally { link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 60000); }
}
