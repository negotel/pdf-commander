# Pasta de trabalho e arquivos recentes

A tela inicial agora lista arquivos ZIP de uma pasta escolhida pelo usuário, substituindo a ação principal de importar um ZIP avulso.

## Uso

1. Clique em **Abrir pasta** e escolha a pasta onde você coloca seus ZIPs.
2. Coloque os ZIPs diretamente nessa pasta. A lista se atualiza a cada cinco segundos enquanto a tela inicial está aberta e ao retornar o foco ao aplicativo. Também existe **Atualizar lista**.
3. Clique em **Abrir etiquetas** num arquivo. Na primeira abertura, ele será processado e poderá iniciar a conversão conforme suas preferências.
4. A tela de etiquetas mostra somente o conteúdo daquele ZIP, inclusive nas ações **Converter todas**, seleção, fila e marcação de impressão.
5. Use **Arquivos da pasta** para voltar à tela inicial.

Os ZIPs originais permanecem intactos. Para novos arquivos extraídos, a pasta `.etiquetas` é criada dentro da pasta de trabalho; os PDFs ficam no cache junto dos TXT. Etiquetas antigas, seus caminhos e PDFs salvos continuam no banco; conteúdo idêntico continua sendo reaproveitado, sem mover ou apagar os arquivos anteriores.

## Arquivos já abertos

O aplicativo calcula SHA-256 do ZIP ao abrir. Se o arquivo já foi processado com sucesso, o conteúdo é o mesmo e os TXT não estão sinalizados como indisponíveis, reutiliza a importação existente sem iniciar novas conversões. Se o ZIP mudou, a extração é refeita com as proteções existentes e deduplicação por conteúdo dos TXT.

Os caminhos das importações anteriores a esta funcionalidade não estavam registrados. Assim, a primeira abertura desses ZIPs pela nova tela percorre o conteúdo; a deduplicação reaproveita os TXT e o cache de PDF compatível.

## Recentes

**Abertos recentemente** fica separado dos arquivos da pasta e mostra até 12 ZIPs abertos, inclusive de outras pastas. Antes de listar cada item, o processo principal verifica se o ZIP ainda existe e é um arquivo regular. Arquivos removidos ou indisponíveis não aparecem; se não existir nenhum recente válido, a seção inteira fica oculta.

Pasta escolhida, vínculo do ZIP com sua importação e data da última abertura ficam no SQLite. A tela inicial volta à pasta escolhida ao reabrir o aplicativo. Os ZIPs aninhados continuam sendo processados pelo importador existente ao abrir o ZIP principal.

## Validação pelo usuário

O agente não executou testes, compilação, aplicativo nem consultas de conversão ao Labelary. Reinicie `npm run dev`, escolha uma pasta, abra um ZIP e confira o retorno à pasta e os recentes. Abra o mesmo ZIP novamente para conferir a reutilização. Depois mova um ZIP para fora da pasta e atualize a lista: ele não deve aparecer nos arquivos nem nos recentes enquanto estiver ausente.
