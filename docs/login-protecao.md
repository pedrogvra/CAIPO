# Proteção de tentativas de login

O login permite até cinco senhas incorretas em uma janela de quinze minutos por e-mail normalizado. Há cinco segundos entre envios. A quinta falha inicia um bloqueio de quinze minutos; ao terminar, as tentativas são renovadas. Um login correto reinicia o contador. Falhas de rede ou indisponibilidade não contam como senha incorreta.

A proteção é persistida no Supabase por uma função acessível somente pelo servidor. O controle usa HMAC do e-mail, sem armazenar e-mail ou senha na tabela de tentativas. Uma reserva temporária impede autenticações simultâneas para a mesma conta; respostas antigas não concluem reservas novas. Os registros inativos são limpos em lotes limitados.

A página exibe contagem regressiva e tentativas restantes. O bloqueio é conferido no servidor mesmo sem armazenamento no navegador; a recuperação de senha continua disponível.

Validação: 2.613 testes automatizados passaram e 21 verificações locais de banco cobriram intervalo, bloqueio, expiração, reservas, isolamento e permissões. A primeira reserva usa a referência de tempo do início da instrução, evitando uma espera indevida no primeiro acesso.

## Auditoria do bloqueio

O endpoint de login do Caipo mantém o bloqueio no banco: cookies, armazenamento local, relógio do aparelho e diferenças de maiúsculas/espaços no e-mail não reiniciam o controle. Pedidos diretos recebem HTTP 429 antes da consulta de senha. Reservas antigas ou conclusões inventadas não zeram o contador.

Foi retirada a chave padrão conhecida de assinatura das sessões. A aplicação agora exige uma chave privada de pelo menos 32 bytes, aceita somente HS256 e exige validade e identificação válidas no cookie. A configuração local foi substituída por uma chave aleatória; sessões assinadas pela chave anterior são rejeitadas. Isso não zera o bloqueio, cuja chave continua vinculada ao controle do servidor.

Escopo: o controle de quinze minutos protege o login do Caipo. A API pública de autenticação do Supabase tem limites próprios e pode verificar senhas fora deste endpoint; seus tokens não são aceitos como sessões do Caipo. Esta auditoria não configurou uma política de quinze minutos no serviço de autenticação do provedor.

A auditoria acrescentou testes de assinatura, expiração, algoritmo e pedidos diretos. As 24 verificações locais do banco incluem dez reservas durante bloqueio, tentativas de finalização falsas e confirmação de que o prazo permanece intacto. O PGlite não simula duas conexões simultâneas; a serialização real usa trava por conta e bloqueio da linha no PostgreSQL.
