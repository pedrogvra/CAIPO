# Animações do Caipo

As animações partem dos SVGs originais fornecidos. Os desenhos das expressões foram preservados; o movimento foi aplicado aos elementos existentes, sem criar novas expressões, sobrancelhas, símbolos ou lágrimas.

Os arquivos originais estão em `public/auth/animations/originals/`, copiados sem alteração. Os nomes mantêm a grafia dos arquivos fornecidos.

| Animação | Referências originais | Arquivos gerados | Ciclo |
| --- | --- | --- | --- |
| Piscadinha | `Caipo piscando.svg`; `Caipo logo 1.svg` para o olho aberto | `public/auth/animations/caipo-wink.svg` e `.gif` | 6.600 ms |
| Choro | `Caipo triste.svg` para as lágrimas; `Caipo triste 2.svg` para a expressão sem lágrimas; `Caipo logo 1.svg` para o retorno ao normal | `public/auth/animations/caipo-cry.svg` e `.gif` | 7.200 ms |
| Dúvida | `Caipo logo 1.svg` | `public/auth/animations/caipo-confused.svg` e `.gif` | 6.800 ms |
| Raiva | `Caipo com raiva.svg` | `public/auth/animations/caipo-angry.svg` e `.gif` | 6.800 ms |
| Susto | `Caipo assutado.svg` | `public/auth/animations/caipo-surprised.svg` e `.gif` | 6.400 ms |

A piscadinha mantém um olho fechado por 3 segundos antes de voltar, acompanhada de uma leve pose. No choro, as lágrimas do próprio desenho se formam, crescem e caem até sair por completo da imagem, com um pequeno soluço do corpo. Ao final, os olhos e o bico retornam suavemente ao rosto normal. A dúvida combina inclinações da cabeça e olhares laterais. A raiva ganha uma respiração mais marcada e tremores; o susto tem antecipação, salto e acomodação. Todos os movimentos reaproveitam os elementos dos desenhos originais.

Choro, raiva e susto voltam ao rosto normal pela interpolação dos contornos dos olhos e do bico. Na raiva e no susto, as sobrancelhas se recolhem sobre os olhos e a abertura vermelha do bico se fecha por compressão. As transições mantêm as cores opacas, sem sobrepor dois rostos ou esmaecer a expressão. As lágrimas também mantêm suas cores durante a queda e reiniciam somente depois de sair da área visível.

No choro, a sobrancelha se forma gradualmente a partir da borda superior do olho, acompanhando o fechamento. Os pontos de união entre a pálpebra e a sobrancelha mantêm sua correspondência durante a transição, preservando o contorno inferior e o desenho original da expressão.

## Uso e prévia

Prefira os SVGs nas páginas web para manter a nitidez. Os GIFs são exportações das mesmas animações para compartilhar ou usar onde SVG animado não for aceito.

Com o sistema em execução, abra `/auth/animations/index.html` para ver a galeria. O primeiro cartão usa a piscada em `public/auth/caipo-blink.svg` e `.gif`; os outros cinco mostram as animações desta pasta. Os links para baixar SVG e GIF ficam em cada cartão.

Na galeria, o Caipo acompanha o ponteiro suavemente e reage a clique ou toque. Também é possível navegar com Tab e acionar cada personagem com Enter ou Espaço. O botão ao lado repete a expressão, e **Brincar com todos** aciona os seis juntos. O desenho de cada Caipo continua sendo o SVG original animado.

Essa interação usa o módulo local `caipo-interactive.js`, que carrega o SVG dentro da página; por isso, abra a galeria pelo servidor do sistema. Se o módulo não carregar, as imagens, os botões para repetir e os links de download continuam disponíveis.

Com a preferência de movimento reduzido ativada, os SVGs ficam estáticos e o acompanhamento do ponteiro é desativado. Uma ação explícita — clique, toque, Enter, Espaço ou botão para repetir — permite assistir a um ciclo e volta ao repouso ao terminar.

Os arquivos SVG e GIF baixados contêm as animações em ciclo. A reação ao mouse, ao toque e ao teclado pertence à página e precisa do módulo JavaScript; o GIF e um SVG usado apenas como `<img>` não oferecem essas interações por conta própria.

## Uso nas páginas do sistema

O componente `src/components/auth/CaipoMascot.tsx` é usado por `AuthLayout`. A cena de estudo fica fixa e as camadas do rosto vêm de `caipo-blink.svg`, `Caipo piscando.svg` e `Caipo assutado.svg`. Execute `node scripts/generate-caipo-face-layers.mjs` para atualizá-las a partir desses arquivos.

Para exibir a expressão de susto:

```tsx
import CaipoMascot from '@/components/auth/CaipoMascot';

<CaipoMascot expression="surprised" />
```

A propriedade `expression` aceita `neutral` (padrão), `surprised` e `success`. A piscada automática respeita a preferência por movimento reduzido. O rosto de susto permanece com os olhos abertos e a piscadinha pode ser acionada por clique, toque, Enter ou Espaço nas demais expressões.

## Gerar novamente

Na raiz do projeto, execute:

```sh
node scripts/generate-caipo-emotions.mjs
```

O gerador atualiza os SVGs, os GIFs e a prévia animada da coleção. Os originais permanecem sem alterações.

Para conferir a preservação dos desenhos, a continuidade dos ciclos, a saída completa das lágrimas e a ausência de esmaecimento nas transições:

```sh
node scripts/check-caipo-transitions.mjs
```
