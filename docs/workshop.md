# Quadro · convenções de montagem

**Frente** é a vista a partir de +Z. A origem de oficina é o canto inferior esquerdo. X cresce para a direita, Y para cima, Z para a sala. O quadro (600 × 400 mm de início; 1200 × 800 mm no exemplo) tem um aro opaco nas novas montagens. Projetos antigos mantêm o plano de referência sem aro até escolheres **Adicionar aro 3D**. A parede traseira fica a −100 mm. Na lateral observa-se a partir de −X. Na vista 3D da moldura, a câmara roda até 80° para cada lado e até 80° para cima ou para baixo, sem passar para trás do painel. As cotas são independentes da câmara.

A largura e a altura medem a abertura útil, sem o aro. Ao redimensionar, os centros acompanham a abertura proporcionalmente. Os limites são calculados pelos vértices já rodados. O catálogo mostra as medidas que cabem; a escala só diminui se for necessário. Confirma as novas medidas antes de cortar. Escolhe a secção e depois o tamanho (base × comprimento). Os ângulos indicam esquerda, direita e vértice: 60°/60°/60°, 45°/45°/90° ou 30°/60°/90°. Nos dois últimos a base é a hipotenusa. Trocar a secção preserva o centroide e recalcula o percurso dos raios. H-K9L e F2 alteram o prisma existente ou a próxima inserção. Podes montar até 16 prismas. Seleciona um para mudar o vidro ou a secção. **Preparar outro prisma** desmarca a seleção para configurar a próxima peça. Em **Medidas e posição**, confirma as dimensões reais e a distância ao plano antes de imprimir.

| Medida | Oficina (mm) | Motor (m) |
|---|---|---|
| Horizontal | X = 1000(x + W/2) | x = X/1000 − W/2 |
| Vertical | Y = 1000(y + H/2) | y = Y/1000 − H/2 |
| Afastamento | Z = 1000z | z = Z/1000 |

W e H em metros. Medir ao centro da face refletora ou ao centroide do prisma. Não são furos nem espessuras de suporte. O espelho reflete na frente +Z local. O prisma tem base −Z, aresta do vértice paralela à extrusão +Y. Usar as marcas e os vetores da ficha para distinguir lados. Pitch, yaw e roll são rotações intrínsecas XYZ em graus, mão direita. Perto de yaw ±90° preferir os eixos; a orientação guardada é o quaternion XYZW. A resolução de leitura (0,1 mm e 0,01°) não garante precisão física.

## Antes de cortar

- **Aro** é a largura de cada régua vista de frente (22 mm por defeito); **Profundidade** é a distância de Z=0 até à frente (60 mm). A abertura de 600 × 400 mm dá um exterior de 644 × 444 mm. O painel branco fecha a traseira em Z=0 e recebe os feixes. A energia é somada à da parede traseira, sem simular iluminação indireta. As quatro réguas absorvem a luz incidente; a cor da madeira é ilustrativa. O movimento para nos limites. Se uma rotação ou alteração de profundidade deixar de caber, a peça é reduzida proporcionalmente. Desfazer recupera a medida anterior. Colisões entre peças continuam a impedir a alteração.
- **Resultado** oculta os controlos e os feixes, mantendo os impactos. **Ver sala** mostra o conjunto e **Enquadrar moldura** regressa ao pormenor. Nenhuma destas operações volta a traçar os raios. Muda a hora local para comparar. A percentagem é a potência que chega a todas as superfícies da sala, incluindo luz direta, não a eficiência do prisma. Uma peça pequena pode ficar entre amostras; aumenta **Raios** se necessário.
- O JSON guarda `frame: {rim, depth}` em metros e `profile` no prisma (0, 1 ou 2 pela ordem acima). A ausência destes campos identifica o quadro sem aro e a secção equilátera. Os leitores anteriores à atualização não abrem ficheiros com os novos campos.

## Edição

- Selecionar pela lista ou diretamente na peça. Arrasta o corpo com **Mover**. Em **Rodar**, arrasta na horizontal para virar à esquerda/direita e na vertical para inclinar. Os botões permitem rodar nos três eixos em passos de 5° (1° com encaixe); −/+ alteram Z em 1 mm. Mover no plano XY ou usar Z na vista 3D. Rodar pelos anéis. Encaixe opcional de 1 mm / 1°. Para uma cota exata confirmar o campo com Enter. Escape cancela o gesto; um arrasto confirmado é uma alteração. Desfazer/refazer mantém até 100 alterações recentes.
- O motor v9 aceita vários espelhos e até 16 prismas. As dimensões do prisma são base e extrusão. O encaixe geométrico testa os quatro ou seis vértices; admite ruído de 10⁻⁹ m no contacto com o quadro. Teste por eixos separadores: contacto entre peças não permitido, folga de 10⁻⁵ m para o vidro. Sobreposição só na vista frontal gera aviso. A validação final da sala, fonte, janela e traçado cabe ao [motor](contract.md).
- Durante o gesto mantém-se a projeção anterior. Ao largar, confirma-se a revisão após simular, sem reduzir a amostragem. Repor fecha um aviso de edição rejeitada. Noite e zero raios são válidos. Hora local e fuso IANA seguem o [modelo solar](solar.md); horas repetidas ou inexistentes não são aceites.
- Os nove cenários de laboratório continuam independentes do quadro. **Copiar para quadro** testa as dimensões iniciais sem redimensionar nem deslocar peças. Uma cena demasiado grande é recusada. **Quadro** abre o trabalho da sessão.

## Apontar a uma peça

Seleciona o módulo em **Luz** ou toca no corpo metálico. Escolhe **Apontar LED** e toca no espelho ou prisma, na vista frontal, em 3D ou na lista. **Esc** cancela. O feixe central aponta para o centro da peça nesse instante. Por predefinição é um ajuste único. Para manter a direção alinhada, usa **Fixar alvo** e toca numa peça, ou **Fixar em #** com a peça selecionada. Em **Luz → Seguir alvo** também podes escolher a peça pelo nome. Cada LED tem a sua própria escolha. Uma peça intermédia pode intercetar o feixe e o dorso do espelho não reflete.

Com o alvo fixo, o módulo acompanha o centro quando moves a peça ou o LED. O corpo roda durante o arrasto e o motor recalcula a luz ao largar. A última posição válida é mantida se o conjunto deixar de caber. Para mudar de alvo, volta a apontar. **Libertar** ou **Livre** mantém os últimos ângulos e devolve o ajuste manual. Remover a peça liberta os LEDs que a seguiam; **Desfazer** recupera a peça e as ligações. O JSON guarda o identificador opcional `targetId` e a ficha indica o alvo.

**No plano** (−90° a +90°) parte da perpendicular à régua, para dentro da moldura. Valores positivos apontam para cima nas laterais e para a direita no topo e na base. **Inclinação** (−90° a +90°) é positiva para a sala e negativa para o painel. **Repor ângulos** realinha o módulo com o eixo original. O pivô é o emissor. Um pequeno ajuste à posição pode ser necessário para o corpo caber. A ficha indica a posição final e os ângulos. Em JSON, `pan` e `tilt` são opcionais em graus; a ausência equivale a zero.

## LED integrado e lente convexa

Numa moldura nova, **Luz → LED** usa uma lente positiva de +30 mm, abertura de 12 mm e um emissor de 0,5 mm. O suporte do LED assenta na madeira. O emissor fica 2 mm para dentro da abertura quando perpendicular à régua; ao rodar, a folga ajusta-se ao diâmetro. X e Y medem-se do centro e Z da traseira. **Colimar** iguala a distância LED–lente à focal. Um emissor pontual (Ø 0) dá raios paralelos nessa posição; a fonte de 0,5 mm conserva uma abertura de cerca de 0,95°. Com a mesma lente, experimenta 20 mm (divergente) ou 60 mm (foco nominal a 60 mm depois da lente). O aro opaco pode travar o feixe: posiciona um prisma no percurso e usa **Ver luz** para o inspecionar.

Usa **+ Módulo LED** para inserir até oito módulos. Arrasta o módulo ao longo da madeira. Ao atravessar o painel, o suporte continua na régua atual até o ponteiro chegar a outra. Também podes escolher **Luz → Montagem no aro → Esquerda / Direita / Topo / Base**. Ajusta a posição ao longo da régua (Y nas laterais e X no topo ou na base), a profundidade Z e a lente. Remover o último deixa zero raios. O orçamento de raios é dividido pelos módulos ativos, com potência unitária por módulo. O JSON guarda `led` e `extraLEDs` em metros, com `horizontal` para o topo e a base. Nos projetos anteriores, os módulos livres voltam à régua lateral de origem. Confirma os feixes após a importação. **Solar**, **LED** e **Manual** são alternativas. A lente 3D é esquemática e o traçado começa na sua saída. O modelo é geométrico, sem calibração de um LED comercial.

## Dia solar

1. Em **Projeto e ficheiros → Tríptico · Lisboa** abre [a composição de exemplo](triptico.json), ou usa as tuas peças. Define data, latitude, longitude, fuso, orientação da normal da parede e janela em **Luz** e **Simulação avançada**. A sala é fixa: largura 6 m, altura 4 m, fundo 4,1 m. A textura do aro e os reflexos de estúdio no vidro e no espelho são ilustrativos e independentes do motor ótico.
2. Em **Dia solar → Analisar o dia inteiro**, um worker calcula 288 instantes locais de 00:00 a 23:55, de cinco em cinco minutos. Horas ambíguas ou inexistentes ficam de fora. Sem sol direto ou sem prismas dispensa-se o traçado espectral. O dourado marca luz direta na janela, as cores assinalam dispersão possível. A reprodução pode avançar 5, 15 ou 30 minutos de cada vez e aguarda a confirmação da imagem anterior. O cálculo é invalidado ao alterar a cena física, a data, a janela ou a amostragem.
3. Escolhe uma ocorrência para ver o instante de maior produto entre potência mínima das três bandas e separação na superfície. As distâncias referem-se ao impacto verde; esquerda e direita são vistas de frente para a moldura. A abertura é amostrada com o mesmo número de raios da simulação. Para cada raio e face, usamos os impactos mais fortes de 450, 530 e 620 nm, com pelo menos 0,1% da potência incidente desse raio cada. Exigimos separação azul–vermelho de pelo menos um raio de mancha, verde intermédio (distâncias individuais ≥8% da separação; soma ≤108%). Agrupamos amostras consecutivas por face, não necessariamente pelo mesmo caminho ótico.
4. A deteção é indicativa. Não modela claridade ambiente, nebulosidade, obstruções reais nem o contraste necessário ao olho humano. Pode agregar ramos distintos, omitir efeitos breves ou falhar com poucos raios. Confirma no local antes de cortar. A reprodução não altera os materiais ou a geometria; guarda a hora atual ao exportar, não os resultados do dia.

## Ficheiros

[Exemplo v1](oficina.json). `atum.project.v1` usa metros, IDs inteiros 0…16777216, coordenadas do motor, dimensões e quaternion sem arredondamento de leitura. A fonte manual situa-se em (0,0,2) m; janela em Z=4 m; localização, fuso e hora são incluídos mesmo em modo manual. Rever a localização antes de partilhar. Os resultados são recalculados ao abrir; sem histórico, câmara ou memória WASM no ficheiro. Para reproduzir o PDF abrir o exemplo, selecionar Ficha e imprimir. Desenhos sem escala, agrupados em até três peças por folha com IDs correspondentes.

**Antes de montar:** verificar percurso solar e encandeamento. O modelo não conhece ferragens, espessura do espelho nem resistência estrutural e não certifica a instalação.

## Percurso por vários espelhos

1. Coloca os espelhos e seleciona o LED. Em **Criar percurso**, toca nos espelhos pela ordem do feixe. Se o LED já segue um espelho, escolhe **Refletir de #** e indica o próximo. A lista **Na moldura** também funciona quando um espelho está de perfil.
2. Cada clique roda a face refletora do espelho anterior para enviar o raio central ao centro da peça seguinte. O último espelho aponta para a sala (+Z). **Concluir percurso** ou **Esc** termina a escolha sem perder os passos. Também podes terminar num prisma; a partir daí o vidro determina os caminhos espectrais.
3. Move uma peça ou o LED e a orientação dos espelhos é recalculada. Confirma na ficha as dimensões ajustadas à moldura. Para rodar à mão, escolhe **Libertar percurso**. **Retirar último** encurta a sequência. Remover uma peça corta a sequência nesse ponto. Não se repetem espelhos, nem se pode controlar o mesmo espelho com dois percursos.

Em **Luz**, a potência indicada é o produto das refletividades: 90%, 81%, 72,9% para três espelhos de 90%. O motor traça os raios reais da simulação: abertura finita, obstruções, limite de interações e corte de intensidade podem reduzir a potência recebida. No JSON, `targetId` é a primeira peça; `via`, quando presente, guarda a sequência seguinte. Uma lista vazia representa um espelho a apontar para a sala. Sem `via` o LED apenas segue a peça, sem a rodar.

Exemplo para **Abrir JSON**: [três reflexões](three-reflections.json), 512 raios e três espelhos de 90%.

## Sala e moldura

**Sala** apresenta a parede de 6 × 4 m e o espaço com 4,1 m de profundidade. Arrasta a moldura para pendurá-la ou introduz o centro em centímetros a partir da esquerda e do chão. O contorno nunca sai da parede. A posição desloca os limites óticos da sala relativamente à moldura, não altera as coordenadas das peças. A janela solar conserva a sua posição na sala. O mobiliário dá escala, mas não entra no traçado, não reflete nem bloqueia luz. **Moldura** regressa à edição. Não há navegação livre: usa Frente ou uma das inclinações de 20°. A inspeção da projeção é enquadrada automaticamente.

## Desenho ótico inverso

Liga o LED a um prisma com **Fixar alvo** ou termina um percurso de espelhos num prisma. Também podes abrir **Projeto e ficheiros → Estudo LED · 2 espelhos**. Carrega em **Maximizar arco-íris**, escolhe a superfície e arrasta uma linha ou indica apenas o comprimento. **Desenhar no painel** aceita um traço diretamente sobre a vista frontal. Cada uma das quatro paredes, o chão, o teto e o painel branco tem coordenadas próprias. A linha é um objetivo, não uma projeção inventada.

Escolhe a prioridade (equilíbrio, comprimento, definição das cores ou luminosidade) e autoriza os movimentos desejados. O motor pesquisa orientações nos três eixos e volta a testar a vizinhança da configuração manual em passos até 0,01°. Os deslocamentos do prisma e do LED são locais, até 1 cm por pesquisa. As dimensões permanecem constantes. A configuração atual também é verificada. A pesquisa não garante uma solução exata nem o ótimo global.

**Rápida** usa sete bandas. **Fabrico** reavalia os finalistas com 31 comprimentos de onda de 400 a 700 nm e uma distribuição aproximada de LED branco, com até 400 raios de lançamento no total. A procura isola o LED selecionado. A imagem final inclui todos os LEDs ativos. As bandas de cada amostra têm de chegar à mesma superfície, por ordem. O comprimento liga os centros extremos, a largura mede a sobreposição ao longo do eixo de dispersão. A continuidade estima lacunas e a potência útil é uma fração relativa, não lux. A estabilidade mede retenção do resultado sob perturbações separadas de ±0,25° e ±0,5 mm, em três eixos, peça a peça, sem compensar as restantes. Não é uma garantia de fabrico.

Compara até três previsões antes de aplicar. A linha a tracejado mostra o pedido e o segmento a cores a extensão prevista. O erro de um segmento é a raiz da média dos erros quadráticos nas extremidades, aceitando a ordem inversa. Sem segmento é a diferença absoluta de comprimento. Se não houver bandas separadas no destino, a cena não é alterada. **Aplicar solução** cria um único passo de histórico. **Ver projeção** enquadra o resultado. O JSON guarda o objetivo e a solução; uma nova edição física invalida esta estimativa. **Action** inclui a instalação na parede e os valores da simulação no guia.

## Action · montagem em centímetros

Abre **Action** para consultar os passos da revisão atual e **Descarregar PDF** para uma cópia A4 local. As cotas indicam centros, cantos, vértices e pontos de alinhamento. A origem é o canto interior inferior esquerdo, visto de frente. X cresce para a direita, Y para cima, Z do painel para a sala. A precisão escrita de 0,001 cm não é uma tolerância garantida. Confirma as folgas e os suportes reais antes de furar ou cortar. O PDF é gerado no dispositivo a partir do projeto, sem envio a um servidor.


### Molde 1:1 em A4

Em **Action → Molde 1:1 · PDF**, imprime a primeira folha a 100% (tamanho real), sem ajustar à página. Confirma que a régua mede 100 mm. As folhas têm uma zona útil de 180 × 250 mm com 15 mm comuns. A1 fica no canto superior esquerdo, A2 à sua direita, B1 por baixo. Recorta no tracejado exterior e sobrepõe as cruzes de círculo duplo. Confere a grelha de 5 cm nas duas direções. O contorno inclui o aro. E = espelho, P = prisma. As cruzes simples marcam centros óticos em projeção frontal, não furos. Usa o guia da mesma revisão para profundidades, ângulos e dimensões reais das peças.
