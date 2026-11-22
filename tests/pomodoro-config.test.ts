import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG_POMODORO_PADRAO,LIMITES_POMODORO,duracaoSessaoCronograma,limitarTempo,normalizarConfig,validarConfig,type CampoPomodoro } from '../src/lib/pomodoro-config';

test('duração do cronograma respeita horários, revisões curtas e sessões longas',()=>{
  for(const [inicio,fim,minutos] of [['19:15','19:40',25],['08:00','08:50',50],['09:00','09:07',7],['06:30','09:00',150],['23:00','23:59',59]] as const){
    assert.equal(duracaoSessaoCronograma({horario_inicio:inicio,horario_fim:fim}),minutos);
  }
});
test('horários inválidos não produzem contagens negativas ou infinitas',()=>{
  for(const [inicio,fim] of [['08:00','08:00'],['09:00','08:00'],['bad','10:00'],['25:00','26:00'],['8:00','09:00']]){
    assert.throws(()=>duracaoSessaoCronograma({horario_inicio:inicio,horario_fim:fim}));
  }
});
for(const campo of Object.keys(LIMITES_POMODORO) as CampoPomodoro[]){
  const {min,max}=LIMITES_POMODORO[campo];
  test(`limites de ${campo} protegem digitação e dados recebidos`,()=>{
    assert.equal(limitarTempo(campo,999999999999),max);
    assert.equal(limitarTempo(campo,-10),min);
    assert.equal(limitarTempo(campo,NaN),CONFIG_POMODORO_PADRAO[campo]);
    assert.ok(validarConfig({[campo]:min}));assert.ok(validarConfig({[campo]:max}));
    for(const valor of [min-1,max+1,1.5,NaN,Infinity,'25',null])assert.equal(validarConfig({[campo]:valor}),false);
  });
}
test('configuração não aceita campos extras ou valores malformados',()=>{
  for(const valor of [null,[],{},'25',{tempo_foco:25,usuario_id:'outro'},{tempo_foco:25,extra:1}])assert.equal(validarConfig(valor),false);
  assert.deepEqual(normalizarConfig({tempo_foco:999999,tempo_pausa_curta:-1,tempo_pausa_longa:Infinity}),{tempo_foco:120,tempo_pausa_curta:5,tempo_pausa_longa:15,sessoes_antes_pausa_longa:4});
});
