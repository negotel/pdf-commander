# Converter e imprimir

A tela inicial continua mostrando os arquivos da pasta e os recentes existentes. Ao abrir um ZIP, a tela de documentos separa **Etiquetas** (TXT/ZPL) de **Notas e declarações** (PDFs recebidos). A seleção é limpa ao trocar de grupo; um envio sempre usa o conjunto de IDs confirmado na janela da impressora.

## Ações principais

- **Converter**: prepara as etiquetas selecionadas. Sem seleção, prepara todas as etiquetas de envio do arquivo aberto, reaproveitando PDFs disponíveis. Só aparece no grupo Etiquetas.
- **Imprimir selecionados**: abre a escolha da impressora e cópias. Ao confirmar, o processo principal prepara somente os ZPLs selecionados que ainda não possuem um PDF válido e depois envia a seleção inteira para a impressora escolhida. PDFs recebidos não são enviados ao Labelary.

O processo principal mantém o bloqueio da fila durante preparação e envio. Antes da conversão, valida os arquivos e a impressora; depois dela, confere novamente toda a seleção e a disponibilidade da impressora. Se houver erro, cancelamento ou pausa por limite do Labelary durante a preparação, nenhum arquivo é enviado nesse pedido. A preparação já concluída permanece salva; depois de resolver a pendência, o usuário pode confirmar uma nova impressão, sem reconverter as etiquetas prontas.

A impressão só começa automaticamente como continuação do pedido confirmado em **Imprimir agora**. Retomar uma conversão isolada no modal de andamento não reenvia trabalhos para impressão. Falhas depois que o envio começou mantêm o comportamento existente: parar o lote, preservar os aceitos e não repetir automaticamente envios incertos.

## Interface

Foram removidos os botões duplicados de converter uma etiqueta, converter todas, converter selecionadas e atualizar visualização. A lista oferece uma caixa **Selecionar todos**, pesquisa e um seletor **Mostrar** para A imprimir, Já impressos ou Todos. Marcações manuais ficam recolhidas em **Outras ações**; histórico e troca de tema ficam em **Mais opções**. As configurações existentes permanecem disponíveis.

O agente não executou testes, build, aplicativo, conversões ou impressões nesta alteração. Validação manual: selecione uma etiqueta ainda não convertida, clique em Imprimir selecionados, escolha uma impressora e uma cópia. Confira se prepara e depois envia. Em seguida, confira o grupo Notas e declarações, imprimindo um PDF recebido sem conversão.
