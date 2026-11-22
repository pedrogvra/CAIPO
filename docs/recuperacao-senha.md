# Recuperação de senha

O formulário solicita o envio pelo Supabase Auth. O [modelo de redefinição](../supabase/templates/recovery.html) usa `{{ .ConfirmationURL }}` para inserir o link individual gerado pelo Supabase.

O projeto usa `https://caipo-study.vercel.app/` como **Site URL**. Os endereços `https://caipo-study.vercel.app/redefinir-senha` e `http://localhost:3007/redefinir-senha` estão autorizados em **Authentication → URL Configuration**. Use o endereço público ativo em `NEXT_PUBLIC_APP_URL` no ambiente publicado.

1. Em **Authentication → Emails → SMTP Settings**, configure um remetente verificado e as credenciais de um provedor de e-mail para liberar os modelos personalizados.
2. Em **Authentication → Emails → Reset password**, configure o assunto **Redefina sua senha do Caipo** e cole o HTML do modelo no corpo.

Confirme o fluxo com uma conta de teste que você controla, da chegada do e-mail até o login com a nova senha.
