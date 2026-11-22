import { iniciarConversa, obterPergunta, responderConversa, type ContextoConversa } from '@/services/caipo/conversa';
import { MAX_MENSAGENS_CONVERSA, type EstadoConversa, type MensagemConversa } from './caipo-conversa-storage';
import { dataValida } from './cronograma-acompanhamento';

export function contextoDoCronograma(dia: unknown, nome: string): ContextoConversa {
  if (!dia || typeof dia !== 'object') throw new Error('Cronograma indisponível.');
  const plano=dia as Record<string,unknown>;
  if(!dataValida(plano.data)||!(plano.nome===null||typeof plano.nome==='string')||!Array.isArray(plano.itens))throw new Error('Cronograma inválido.');
  const materias:string[]=[],concluidas:string[]=[];
  for(const value of plano.itens){
    if(!value||typeof value!=='object')throw new Error('Sessão inválida.');
    const item=value as Record<string,unknown>;
    if(typeof item.disponivel!=='boolean'||typeof item.materia!=='string'||typeof item.status!=='string')throw new Error('Sessão inválida.');
    if(!item.disponivel||item.atrasado||!['estudo','revisao'].includes(String(item.tipo)))continue;
    const materia=item.materia.trim();
    if(!materia||materia.length>120||/[\r\n\t]/.test(materia))throw new Error('Matéria inválida.');
    if(!materias.includes(materia))materias.push(materia);
  }
  for(const materia of materias){
    const sessoes=plano.itens.filter(item=>item.materia?.trim()===materia&&item.disponivel&&!item.atrasado&&['estudo','revisao'].includes(item.tipo));
    if(sessoes.length&&sessoes.every(item=>item.status==='concluido'))concluidas.push(materia);
  }
  if(materias.length>80)throw new Error('Cronograma muito extenso.');
  return {data:plano.data,nome:nome.trim().slice(0,100)||'estudante',possuiCronograma:plano.nome!==null,materias,concluidas,diaDescanso:plano.nome!==null&&materias.length===0};
}

function mensagem(autor:MensagemConversa['autor'],texto:string):MensagemConversa {
  return {id:globalThis.crypto.randomUUID(),autor,texto,criadoEm:new Date().toISOString()};
}
function limitar(mensagens:MensagemConversa[]){
  const recentes=mensagens.slice(-MAX_MENSAGENS_CONVERSA);
  while(recentes.length>1&&recentes[0].autor!=='caipo')recentes.shift();
  return recentes;
}
export function prepararConversa(usuarioId:string,contexto:ContextoConversa,salva:EstadoConversa|null):EstadoConversa {
  const mesmaConta=salva?.usuarioId===usuarioId;
  if(mesmaConta&&JSON.stringify(salva.contexto)===JSON.stringify(contexto)){
    try{obterPergunta(salva.perguntaId,contexto);return salva;}catch{ /* A question removed by a later release starts a new branch. */ }
  }
  const primeira=iniciarConversa(contexto);
  const anteriores=mesmaConta&&salva.data===contexto.data?salva.mensagens:[];
  const aviso=anteriores.length?[mensagem('caipo','Vou considerar o cronograma atualizado para continuarmos a conversa.')]:[];
  return {versao:1,usuarioId,data:contexto.data,contexto,perguntaId:primeira.id,mensagens:limitar([...anteriores,...aviso,mensagem('caipo',primeira.texto)]),atualizadoEm:new Date().toISOString()};
}
export function responderEstado(estado:EstadoConversa,opcaoId:string):EstadoConversa {
  const pergunta=obterPergunta(estado.perguntaId,estado.contexto),opcao=pergunta.opcoes.find(item=>item.id===opcaoId);
  if(!opcao)throw new Error('Escolha uma das respostas disponíveis.');
  const resultado=responderConversa(pergunta.id,opcaoId,estado.contexto);
  return {...estado,perguntaId:resultado.proxima.id,mensagens:limitar([...estado.mensagens,mensagem('usuario',opcao.texto),mensagem('caipo',resultado.resposta),mensagem('caipo',resultado.proxima.texto)]),atualizadoEm:new Date().toISOString()};
}
