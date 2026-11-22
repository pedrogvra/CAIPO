export class AcompanhamentoStorageError extends Error {
  constructor(public code: string) { super('Não foi possível acessar o acompanhamento.'); }
}
export function getAcompanhamentoStorage() {
  const url=(process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL)?.trim().replace(/\/+$/,'');
  const key=(process.env.SUPABASE_SERVICE_ROLE_KEY||process.env.SUPABASE_SERVICE_ROLE)?.trim();
  if(!url||!key)return null;
  return async (table:string, params:Record<string,string|number>={}, body?:unknown):Promise<unknown>=>{
    const query=new URLSearchParams(Object.entries(params).map(([k,v])=>[k,String(v)]));
    const response=await fetch(`${url}/rest/v1/${table}?${query}`,{method:body===undefined?'GET':'POST',headers:{apikey:key,Authorization:`Bearer ${key}`,'Content-Type':'application/json'},cache:'no-store',signal:AbortSignal.timeout(15000),...(body===undefined?{}:{body:JSON.stringify(body)})});
    const data=await response.json().catch(()=>null);
    if(!response.ok)throw new AcompanhamentoStorageError(typeof data?.message==='string'&&/^(CRONOGRAMA_|CAIPO_)/.test(data.message)?data.message:'INDISPONIVEL');
    return data;
  };
}
