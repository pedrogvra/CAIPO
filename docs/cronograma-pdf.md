# Exportação de cronograma em PDF

Na página Cronograma, o botão **Salvar em PDF** aparece junto ao nome do cronograma salvo. O diálogo permite escolher papel A4 vertical ou horizontal e incluir ou retirar fundo e elementos decorativos.

- A versão decorada reutiliza o logo e as flores locais da identidade visual conferida no Figma (`UmfOi8enF4RlK21L4ueThy`, nó `2017:180`): azul escuro, amarelo no canto superior direito e azul no inferior direito. A versão simples tem fundo branco e a logo monocromática do Caipo em azul-escuro, sem flores ou fundos coloridos nos cartões.
- A orientação horizontal usa até sete colunas; a vertical reorganiza os dias em até quatro colunas. As sessões são ordenadas por horário e distribuídas em páginas adicionais quando necessário.
- São incluídos os dias selecionados para estudo e os dias que possuem compromissos, mesmo fora da disponibilidade de estudo. Estudo, revisão, pausa e atividade fixa têm indicação por texto.
- O PDF é gerado no navegador, com os dados já carregados. A exportação não grava no banco nem envia o cronograma a um serviço externo. Fontes e imagens são arquivos locais da aplicação.
- Poppins Regular e SemiBold são incorporadas ao PDF; a licença acompanha os arquivos em `public/fonts/OFL-Poppins.txt`. Caracteres ausentes na fonte são substituídos por `?` para não interromper a geração.
- A geração bloqueia envios duplicados. Em caso de erro, o diálogo preserva as escolhas e permite tentar novamente. A confirmação informa que o download foi iniciado, sem presumir que o usuário concluiu o salvamento no dispositivo.

Verificações realizadas: quatro downloads reais no navegador; orientação, decoração, falha de carregamento e layout entre 320 e 1440 px; extração dos textos das quatro versões; inspeção visual dos PDFs e de todas as páginas de um caso extenso com 90 sessões. Os testes automatizados cobrem também nomes longos sem espaços, cronograma vazio, recursos inválidos e títulos com quebras de linha.
