import test from 'node:test';
import assert from 'node:assert/strict';
import { iniciarConversa, obterPergunta, responderConversa, type ContextoConversa } from '../src/services/caipo/conversa';

const estudo: ContextoConversa = { data:'2026-10-31', nome:'Maria Clara', possuiCronograma:true, materias:['Física','Redação'], concluidas:[], diaDescanso:false };
const descanso: ContextoConversa = { ...estudo, materias:[], diaDescanso:true };
const semPlano: ContextoConversa = { ...estudo, possuiCronograma:false, materias:[], diaDescanso:false };
const concluidas: ContextoConversa = { ...estudo, concluidas:['Física','Redação'] };

for (const [nome, contexto] of Object.entries({ estudo, descanso, semPlano, concluidas })) {
  test(`todas as ramificações em ${nome} têm resposta própria, próximo passo válido e nenhuma opção Outro`,()=>{
    const fila=['inicio'];const visitados=new Set<string>();const respostas=new Set<string>();let totalOpcoes=0;
    while(fila.length){
      const id=fila.shift()!;if(visitados.has(id))continue;visitados.add(id);
      const pergunta=obterPergunta(id,contexto);
      assert.ok(pergunta.texto.trim());assert.ok(pergunta.opcoes.length>=3||id.startsWith('escolher-'));
      assert.equal(new Set(pergunta.opcoes.map(o=>o.id)).size,pergunta.opcoes.length);
      for(const opcao of pergunta.opcoes){
        totalOpcoes++;assert.ok(opcao.texto.trim());assert.doesNotMatch(opcao.texto,/^outr[oa]s?[.!?]?$/i);
        const resposta=responderConversa(id,opcao.id,contexto);
        assert.ok(resposta.resposta.length>30);assert.ok(resposta.proxima.id);respostas.add(resposta.resposta);
        fila.push(resposta.proxima.id);
      }
    }
    assert.ok(visitados.size>=30,`somente ${visitados.size} perguntas alcançáveis`);
    assert.ok(totalOpcoes>=100,`somente ${totalOpcoes} opções alcançáveis`);
    assert.ok(respostas.size>=100,`somente ${respostas.size} respostas distintas`);
  });
}

test('queixa de barulho recebe acolhimento e alternativas sobre ruído, sem elogio fora de contexto',()=>{
  const resposta=responderConversa('foco','ruido',estudo);
  assert.match(resposta.resposta,/Barulho.*concentração/);
  assert.doesNotMatch(resposta.resposta,/que legal|perfeito|muito bom|orgulhoso/i);
  assert.equal(resposta.proxima.id,'ruido');
  const semControle=responderConversa('ruido','nao',estudo);
  assert.match(semControle.resposta,/Nem todo ambiente pode ser controlado/);
  assert.equal(semControle.proxima.id,'ruido-limite');
  assert.match(responderConversa('ruido-limite','reagendar',estudo).resposta,/sem ser marcada como concluída/);
});

test('matérias vêm do cronograma, com pergunta e retorno específicos para a matéria escolhida',()=>{
  const pergunta=obterPergunta('escolher-materia',estudo);
  assert.deepEqual(pergunta.opcoes.map(o=>o.texto),['Física','Redação']);
  const escolhida=responderConversa('escolher-materia','materia:1',estudo);
  assert.match(escolhida.resposta,/Redação/);assert.match(escolhida.proxima.texto,/Redação/);
  const ruido=responderConversa('materia-trava:1','ruido',estudo);
  assert.match(ruido.resposta,/ruído.*Redação/);assert.equal(ruido.proxima.id,'ruido');
  assert.throws(()=>obterPergunta('materia:2',estudo));
  assert.throws(()=>responderConversa('escolher-materia','materia:99',estudo));
});

test('dia livre não inventa matéria, sessão anterior nem obrigação de estudar',()=>{
  const pergunta=iniciarConversa(descanso);
  assert.match(pergunta.texto,/dia para descansar/);
  assert.doesNotMatch(pergunta.texto,/Física|Redação|Pomodoro de hoje/);
  assert.match(responderConversa('inicio','culpa',descanso).resposta,/não é uma falha nem uma dívida/);
  assert.match(responderConversa('fechamento','naoestudei',descanso).resposta,/dia livre/);
  assert.throws(()=>obterPergunta('escolher-materia',descanso));
  assert.throws(()=>obterPergunta('materia:0',descanso));
});

test('ausência de plano não é apresentada como um dia de descanso planejado',()=>{
  const pergunta=iniciarConversa(semPlano);
  assert.match(pergunta.texto,/ainda não tem um cronograma/);
  assert.doesNotMatch(pergunta.texto,/dia para descansar|sessões.*concluídas/);
});

test('sessões concluídas oferecem reflexão e descanso, sem alegar que não restam dúvidas',()=>{
  const pergunta=iniciarConversa(concluidas);
  assert.match(pergunta.texto,/aparecem concluídas/);
  assert.match(responderConversa('inicio','duvida',concluidas).resposta,/não significa que todas as dúvidas desapareceram/);
  assert.match(obterPergunta('materia:0',concluidas).texto,/mesmo depois da sessão concluída/);
});

test('todas as opções são validadas no contexto da pergunta atual',()=>{
  for(const id of ['__proto__','constructor','inexistente','materia:-1','materia:00'])assert.throws(()=>obterPergunta(id,estudo));
  assert.throws(()=>responderConversa('foco','materia:0',estudo));
  assert.throws(()=>responderConversa('inicio','__proto__',estudo));
  assert.throws(()=>responderConversa('inexistente','foco',estudo));
});

test('reabrir a pergunta com o mesmo contexto preserva opções e resposta, sem aleatoriedade',()=>{
  assert.deepEqual(iniciarConversa(estudo),iniciarConversa(estudo));
  assert.deepEqual(responderConversa('foco','ruido',estudo),responderConversa('foco','ruido',estudo));
  const opcoes=obterPergunta('escolher-materia',estudo);opcoes.opcoes[0].texto='Alterada';
  assert.equal(obterPergunta('escolher-materia',estudo).opcoes[0].texto,'Física');
});

test('nomes e matérias são normalizados sem modificar o contexto original',()=>{
  const contexto={...estudo,nome:'  Maria\nClara  ',materias:['  Física\n','Física','Redação']};
  assert.deepEqual(obterPergunta('escolher-materia',contexto).opcoes.map(o=>o.texto),['Física','Redação']);
  assert.match(iniciarConversa(contexto).texto,/Oi, Maria!/);
  assert.equal(contexto.materias.length,3);
});

test('matérias longas e listas maiores respeitam os limites do histórico sem perder a última opção permitida',()=>{
  const materias=Array.from({length:80},(_,i)=>`${i} ${'a'.repeat(278)}`.slice(0,280));
  const contexto={...estudo,materias};
  const pergunta=obterPergunta('escolher-materia',contexto);
  assert.equal(pergunta.opcoes.length,80);
  assert.equal(pergunta.opcoes.at(-1)?.texto,materias[79]);
  assert.ok(iniciarConversa(contexto).texto.length<=1500);
  const resposta=responderConversa('escolher-materia','materia:79',contexto);
  assert.ok(resposta.resposta.length<=1500);assert.ok(resposta.proxima.texto.length<=1500);
});
