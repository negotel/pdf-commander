# PDFs recebidos no ZIP

A importação agora procura TXT com ZPL e arquivos PDF, incluindo ZIPs aninhados. PDFs válidos entram na mesma lista e fila de impressão, prontos para visualizar, sem consultar o Labelary. O original é salvo como `.pdf`, mantendo seus bytes; SHA-256 impede duplicação de conteúdo e nomes diferentes preservam colisões sem sobrescrever.

## Validação

O processo principal confere assinatura, estrutura, páginas e dimensões do PDF com `pdf-lib`, sem executar conteúdo do documento. PDFs protegidos por senha, inválidos, acima de 32 MiB ou com mais de 1.000 páginas são rejeitados com erro no processamento. A biblioteca fica incorporada ao código compilado do processo principal, evitando empacotar cópias completas adicionais.

Importações anteriores são identificadas por versão. Na primeira reabertura do mesmo ZIP após esta atualização, o conteúdo será percorrido novamente para incluir PDFs antes ignorados. Os TXT e PDFs já gerados continuam sendo reaproveitados pelas regras existentes.

## Impressão

O tamanho de papel é o configurado em **Configurações → Tamanho da etiqueta**. A janela de escolha da impressora informa esse tamanho antes do envio. Tanto PDFs recebidos como os gerados de ZPL são ajustados proporcionalmente e centralizados nesse papel, sem recortar ou distorcer o conteúdo. Pode sobrar margem quando as proporções são diferentes; um PDF A4 com muito espaço branco terá todo esse espaço preservado no ajuste.

Cada página do PDF corresponde a uma página no papel de etiqueta. Não há recorte automático de várias etiquetas posicionadas dentro de uma única página A4. Os originais não são redimensionados nem regravados em disco; o ajuste só ocorre na preparação da impressão. O driver da impressora precisa estar configurado para o mesmo papel.

A fila continua exigindo seleção explícita e escolha da impressora. PDFs incluídos não são enviados automaticamente para impressão. Permanecem os limites de 50 páginas por envio e 96 milhões de pixels por arquivo; falhas interrompem o lote e não provocam reenvio automático.

**Converter todas** e **Atualizar visualização** reutilizam PDFs originais, sem tentar tratá-los como ZPL e sem enviá-los ao Labelary. A marcação de impressa funciona igualmente para PDFs e etiquetas de ZPL.

## Validação manual

O agente não executou testes, build, visualização nem impressão. Reinicie o aplicativo, abra novamente um ZIP contendo TXT e PDF e confira a presença dos PDFs na lista. Confirme o tamanho em Configurações e imprima uma única página para verificar proporção e leitura antes de enviar o lote completo.
