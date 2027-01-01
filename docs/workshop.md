# Quadro · convenções de montagem

**Frente** é a vista a partir de +Z. A origem de oficina é o canto inferior esquerdo. X cresce para a direita, Y para cima, Z para a sala. O quadro (600 × 400 mm de início; 1200 × 800 mm no exemplo) é uma referência, não interceta luz. A parede traseira fica a −100 mm. Na lateral observa-se a partir de −X. A vista 3D é para inspeção; as cotas são independentes da câmara.

A largura e a altura medem a abertura útil, sem o rebordo decorativo. Alterá-las mantém as peças à mesma distância do centro; a aplicação rejeita medidas que deixem peças de fora. O catálogo oferece três tamanhos do mesmo prisma equilátero (lado × comprimento), não três geometrias óticas. H-K9L e F2 alteram o prisma existente ou a próxima inserção. Só se pode montar um prisma de cada vez. Em **Medidas e posição**, confirma as dimensões reais e a distância ao plano antes de imprimir.

| Medida | Oficina (mm) | Motor (m) |
|---|---|---|
| Horizontal | X = 1000(x + W/2) | x = X/1000 − W/2 |
| Vertical | Y = 1000(y + H/2) | y = Y/1000 − H/2 |
| Afastamento | Z = 1000z | z = Z/1000 |

W e H em metros. Medir ao centro da face refletora ou ao centroide do prisma. Não são furos nem espessuras de suporte. O espelho reflete na frente +Z local. O prisma tem secção equilátera, base −Z, aresta do vértice paralela à extrusão +Y. Usar as marcas e os vetores da ficha para distinguir lados. Pitch, yaw e roll são rotações intrínsecas XYZ em graus, mão direita. Perto de yaw ±90° preferir os eixos; a orientação guardada é o quaternion XYZW. A resolução de leitura (0,1 mm e 0,01°) não garante precisão física.

## Edição

- Selecionar pela lista ou diretamente na peça. Mover no plano XY ou usar Z na vista 3D. Rodar pelos anéis. Encaixe opcional de 1 mm / 1°. Para uma cota exata confirmar o campo com Enter. Escape cancela o gesto; um arrasto confirmado é uma alteração. Desfazer/refazer mantém até 100 alterações recentes.
- O motor v4 aceita vários espelhos e um prisma. As dimensões do prisma são lado e extrusão. O encaixe geométrico testa os quatro ou seis vértices; admite ruído de 10⁻⁹ m no contacto com o quadro. Teste por eixos separadores: contacto entre peças não permitido, folga de 10⁻⁵ m para o vidro. Sobreposição só na vista frontal gera aviso. A validação final da sala, fonte, janela e traçado cabe ao [motor](contract.md).
- Durante o gesto mantém-se a projeção anterior. Ao largar, confirma-se a revisão após simular, sem reduzir a amostragem. Repor fecha um aviso de edição rejeitada. Noite e zero raios são válidos. Hora local e fuso IANA seguem o [modelo solar](solar.md); horas repetidas ou inexistentes não são aceites.
- Os nove cenários de laboratório continuam independentes do quadro. **Copiar para quadro** testa as dimensões iniciais sem redimensionar nem deslocar peças. Uma cena demasiado grande é recusada. **Quadro** abre o trabalho da sessão.

## Ficheiros

[Exemplo v1](oficina.json). `atum.project.v1` usa metros, IDs inteiros 0…16777216, coordenadas do motor, dimensões e quaternion sem arredondamento de leitura. A fonte manual situa-se em (0,0,2) m; janela em Z=4 m; localização, fuso e hora são incluídos mesmo em modo manual. Rever a localização antes de partilhar. Os resultados são recalculados ao abrir; sem histórico, câmara ou memória WASM no ficheiro. Para reproduzir o PDF abrir o exemplo, selecionar Ficha e imprimir. Desenhos sem escala, agrupados em até três peças por folha com IDs correspondentes.

**Antes de montar:** verificar percurso solar e encandeamento. O modelo não conhece ferragens, espessuras reais nem resistência estrutural e não certifica a instalação.
