import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PDFDocument, PDFDict, PDFName } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { gerarCronogramaPdf, quebrarTextoPdf } from '../src/lib/cronograma-pdf';
import type { CronogramaCompleto } from '../src/types/cronograma';

const pixel = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64'));
const recursos = { fonte: new Uint8Array(readFileSync('public/fonts/Poppins-Regular.ttf')), fonteNegrito: new Uint8Array(readFileSync('public/fonts/Poppins-SemiBold.ttf')), logo: pixel };
const exemplo = (): CronogramaCompleto => ({ id: 'c', usuario_id: 'u', nome: 'Minha semana de estudos', dias_disponiveis: [1, 2, 3, 4, 5], sessoes: [
  { id: '2', cronograma_id: 'c', materia: 'Revisão de Português', dia_semana: 1, horario_inicio: '10:00', horario_fim: '10:50', tipo: 'revisao' },
  { id: '1', cronograma_id: 'c', materia: 'Matemática', dia_semana: 1, horario_inicio: '08:00', horario_fim: '08:50', tipo: 'estudo' },
  { id: '3', cronograma_id: 'c', materia: 'Compromisso no domingo', dia_semana: 0, horario_inicio: '09:00', horario_fim: '10:00', tipo: 'atividade_fixa' },
] });

for (const orientacao of ['vertical', 'horizontal'] as const) for (const decorado of [true, false]) {
  test(`PDF ${orientacao}, decoração ${decorado}: orientação, imagens e dados preservados`, async () => {
    const dados = exemplo(), original = JSON.stringify(dados);
    const bytes = await gerarCronogramaPdf(dados, [], { orientacao, decorado }, { ...recursos, logo: pixel, florAmarela: pixel, florAzul: pixel });
    const pdf = await PDFDocument.load(bytes);
    const primeira = pdf.getPage(0);
    assert.equal(primeira.getWidth() > primeira.getHeight(), orientacao === 'horizontal');
    assert.equal(Math.round(Math.min(primeira.getWidth(), primeira.getHeight())), 595);
    const imagens = primeira.node.Resources()?.lookup(PDFName.of('XObject'));
    assert.ok(imagens instanceof PDFDict);
    assert.equal(imagens.keys().length, decorado ? 3 : 1);
    assert.equal(pdf.getTitle(), dados.nome);
    assert.equal(JSON.stringify(dados), original);
    assert.ok(pdf.getPageCount() >= 1);
  });
}

test('muitas sessões e nome sem espaços recebem páginas adicionais sem falhar', async () => {
  const dados = exemplo();
  dados.sessoes = Array.from({ length: 120 }, (_, i) => ({ ...dados.sessoes[1], id: String(i), materia: `Sessão ${i} ${'UmaMatériaExtensa'.repeat(5)}` }));
  const bytes = await gerarCronogramaPdf(dados, [], { orientacao: 'horizontal', decorado: false }, recursos);
  assert.ok((await PDFDocument.load(bytes)).getPageCount() > 1);
});

test('cronograma sem sessões e caracteres fora da fonte não interrompem exportação', async () => {
  const dados = { ...exemplo(), nome: 'Estudos 📚', sessoes: [] };
  const bytes = await gerarCronogramaPdf(dados, [], { orientacao: 'vertical', decorado: false }, recursos);
  assert.equal((await PDFDocument.load(bytes)).getPageCount(), 1);
});

test('quebra de nomes longos respeita largura e mantém o texto completo', async () => {
  const pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit);
  const fonte = await pdf.embedFont(recursos.fonte);
  const palavra = 'MatériaSemEspaços'.repeat(20);
  const linhas = quebrarTextoPdf(palavra, fonte, 10, 70);
  assert.equal(linhas.join(''), palavra);
  assert.ok(linhas.every(linha => fonte.widthOfTextAtSize(linha, 10) <= 70));
});

test('recursos ausentes e horários inválidos geram erro antes de baixar', async () => {
  await assert.rejects(gerarCronogramaPdf(exemplo(), [], { orientacao: 'horizontal', decorado: true }, recursos));
  const dados = exemplo(); dados.sessoes[0].horario_inicio = '99:00';
  await assert.rejects(gerarCronogramaPdf(dados, [], { orientacao: 'horizontal', decorado: false }, recursos));
});

test('quebras de linha no título não causam paginação sem fim nem cortes', async () => {
  const dados = { ...exemplo(), nome: 'A\n'.repeat(40).trim() };
  for (const orientacao of ['horizontal', 'vertical'] as const) {
    const bytes = await gerarCronogramaPdf(dados, [], { orientacao, decorado: false }, recursos);
    const pdf = await PDFDocument.load(bytes);
    assert.ok(pdf.getPageCount() < 4);
    assert.equal(pdf.getTitle(), Array(40).fill('A').join(' '));
  }
});
