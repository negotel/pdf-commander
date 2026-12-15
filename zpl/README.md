# Gerenciador de Etiquetas ZPL

Base desktop Windows com Electron, React, TypeScript, Vite e Tailwind CSS.

## Desenvolvimento

Requer Node.js 22.12+ e npm.

```powershell
npm install
npm run dev
```

## Validação e build

```powershell
npm run build
npm run preview
npm test
npm run test:desktop
```

Etapa atual: importação recursiva de ZIPs, SQLite, SHA-256, histórico, conversão online ZPL → PDF com Labelary, cache, visualizador PDF.js e impressão dos PDFs em uma impressora escolhida pelo usuário. Envio ZPL RAW/TCP, exportação e instalador ainda não foram implementados. O build atual gera os arquivos da aplicação em `dist`, não um instalador.

Clique em **Adicionar etiquetas** e escolha seu ZIP. Na primeira vez, o aplicativo pede uma pasta para guardar suas etiquetas; nas próximas vezes, reutiliza essa escolha. A pasta pode ser alterada em **Configurações**. TXT válidos estruturalmente são preservados byte a byte. A validação estrutural não garante compatibilidade de renderização. ZIPs com erro podem ter etiquetas já concluídas: elas são preservadas e o histórico indica a falha. Reimportar reaproveita etiquetas idênticas, sem duplicar arquivos.

O banco `labels.sqlite` fica em `app.getPath('userData')` (normalmente `%APPDATA%/gerenciador-etiquetas-zpl`). Na inicialização, caminhos e hashes são conferidos. Arquivos ausentes ou adulterados são sinalizados; reimportar recupera o registro sem sobrescrever arquivos existentes. Trocar a pasta afeta somente gravações futuras, sem mover os arquivos anteriores.

## Limites de segurança

Configuração opcional em `import-limits.json`, na mesma pasta do banco. As alterações são lidas antes de cada importação. Valores inteiros positivos; cada valor pode ser aumentado até quatro vezes o padrão. ZIPs criptografados, links, entradas com nomes inseguros e CRC inválido são rejeitados. Nenhum arquivo do ZIP é executado. ZIPs aninhados ficam em memória limitada, sem extração em pasta temporária.

```json
{
  "maxDepth": 12,
  "maxEntries": 10000,
  "maxEntryBytes": 33554432,
  "maxTotalBytes": 536870912,
  "maxArchiveBytes": 134217728,
  "maxCompressionRatio": 200
}
```

Entradas e bytes descompactados compartilham orçamento entre todos os ZIPs aninhados. A extração mostra percentual e entradas concluídas do ZIP atual, além de contadores globais e MB descompactados. Ao entrar em um ZIP aninhado, a barra passa a representar esse ZIP; ao retornar, representa o ZIP pai. O total global de etiquetas só é conhecido ao terminar a descoberta. O SQLite usa `node:sqlite`, sem módulo nativo de terceiros; no Node 22 pode ser exibido um aviso de recurso experimental.

## Conversão PDF e limites Labelary

- A integração online foi autorizada. Ela transmite o TXT original por HTTPS ao Labelary; não exige chave no plano gratuito.
- Em **Configurações**, escolha o tamanho da etiqueta e a qualidade, depois clique em **Salvar preferências**. Existem tamanhos prontos e opção de informar outro tamanho. O padrão técnico é 100 × 150 mm e 8 dpmm (aproximadamente 203 dpi); a interface apresenta a qualidade como Padrão.
- Com **Preparar a visualização automaticamente** marcado, a extração termina e a preparação começa automaticamente. Para arquivos já importados, use **Preparar visualizações**; com checkboxes selecionados, a ação informa quantas etiquetas serão preparadas. Uma fila pausada também oferece **Continuar preparação**.
- Uma requisição por vez, com intervalo mínimo de 1,1 s entre tentativas. A API gratuita documenta 3 requisições/s e 5.000/dia. O aplicativo usa um orçamento conservador de 4.500 tentativas em janela móvel de 24h, persistido no SQLite; isso não conhece o consumo de outros programas no mesmo IP.
- Antes de enviar, bloqueia TXT acima de 1.000.000 bytes e mais de 50 etiquetas, incluindo quantidades `^PQ`. Não remove comandos nem divide automaticamente arquivos, para preservar recursos gráficos e semântica.
- HTTP 429 e 5xx respeitam `Retry-After`, com até três tentativas no total. Esperas de mais de um minuto e quota diária pausam a fila, preservando o horário mínimo para retomada mesmo após reiniciar. Sem indicação de prazo em quota diária, a proteção espera 24h.
- Cancelar interrompe a requisição local e mantém PDFs concluídos; o serviço ainda pode contar a tentativa enviada. Retomar reutiliza o cache e tenta as etiquetas restantes. Não há retomada automática ao abrir o aplicativo.
- O cache usa conteúdo + dimensões + resolução + revisão da integração. PDFs ficam na pasta `.pdf-cache` junto dos TXT. **Atualizar visualização** ignora o cache e consome nova requisição.
- Todos os formatos do TXT são solicitados em um PDF multipágina. O visualizador tem zoom e navegação entre páginas; seus recursos ficam no projeto, sem CDN.
- A integração habilita o linter do Labelary e rejeita avisos, exceto o aviso específico de campo vazio (`Field without content`), além de bloquear comandos fora de um conjunto conservador. Vinte avisos ou cabeçalho malformado continuam bloqueados, pois o provedor pode omitir avisos além desse limite. Isso pode rejeitar etiquetas válidas; o erro fica visível e o original é preservado. A ausência de avisos não garante equivalência física: confira Z64, fontes, recursos gráficos e dimensões com suas etiquetas reais.
- Novas conversões exigem internet. PDFs já armazenados podem ser visualizados offline.

Fontes: [contrato e limites](https://labelary.com/service.html), [quota e Retry-After](https://labelary.com/faq.html), [comandos documentados](https://labelary.com/docs.html).

## Validação manual desta etapa

Conforme solicitado, o agente não executou testes, build, verificação TypeScript nem requisições de conversão ao Labelary nesta etapa.

1. Reinicie `npm run dev` e clique em **Adicionar etiquetas**. Escolha um ZIP pequeno; a pasta só é solicitada se ainda não houver uma configurada.
2. Acompanhe os dois painéis: abertura do arquivo e preparação das visualizações.
3. Clique numa etiqueta com **Pronta para visualizar**, confira conteúdo, zoom e páginas.
4. Reimporte o ZIP: os TXT devem ser reaproveitados e a conversão deve informar uso do cache.
5. Feche e reabra o aplicativo para conferir persistência; PDFs já em cache devem abrir sem internet.

Em caso de falha, envie o erro exibido na etiqueta ou no painel da fila. Não reenvie um lote repetidamente durante uma pausa por quota.

## Organização da interface

A tela principal reúne a lista à esquerda e a visualização à direita, com botões visíveis para selecionar todas ou limpar a seleção. **Filtrar etiquetas** começa recolhido e explica os filtros com **De qual arquivo?** e **Quais etiquetas mostrar?**. Configurações, detalhes de erros e histórico ficam fora do fluxo principal. O tema claro é o padrão; o botão de tema alterna para o escuro. Esta revisão de interface não foi executada nem testada pelo agente, conforme solicitado.

## Impressão com escolha da impressora

1. Marque as etiquetas que deseja imprimir. Para todas, use **Selecionar todas** (aplica-se à lista exibida).
2. Clique em **Imprimir selecionadas**. A janela lista as impressoras instaladas no Windows.
3. Escolha a impressora e a quantidade de cópias de cada arquivo. Nenhuma impressora é escolhida automaticamente no primeiro uso.
4. Confira o papel e clique em **Imprimir agora**. Se um PDF tiver várias páginas, todas são enviadas.

O processo principal valida IDs, impressora e cópias (1–100), confere todos os PDFs antes de iniciar e não faz novas conversões. O envio usa somente os IDs selecionados, independentemente da etiqueta aberta no visualizador. A impressora é validada novamente pela lista do Windows; não há fallback para outra impressora.

PDF.js prepara as páginas numa janela isolada local e oculta, usando o tamanho físico de cada página e a resolução salva com o PDF. O Electron envia o conteúdo renderizado para a impressora explicitamente selecionada. O limite de preparação é de 50 páginas e 96 milhões de pixels por arquivo; arquivos acima disso ou com páginas de tamanhos diferentes são recusados, sem redução silenciosa de qualidade. O papel e o tamanho configurados no driver precisam corresponder à etiqueta.

O painel mostra arquivos aceitos pela fila do Windows, não confirmação física de impressão. **Parar próximos envios** impede os próximos arquivos, mas não remove trabalhos já aceitos. Uma falha interrompe o lote, sem tentativa automática que possa duplicar a impressão. Em caso de timeout ou interrupção, confira a fila do Windows antes de repetir.

O histórico **Envios para impressão** registra impressora, cópias, quantidade enviada e erros. SQLite também registra o estado individual de cada arquivo enviado. Ao reabrir após interrupção, trabalhos em envio são sinalizados como resultado incerto.

Esta etapa não foi executada nem testada: o agente não iniciou o aplicativo, não fez build e não enviou nenhum trabalho a uma impressora. Para validar manualmente, reinicie `npm run dev`, selecione uma única etiqueta pronta e envie uma cópia para a impressora escolhida. Confira o resultado antes de enviar o lote completo.

## Fila e etiquetas já impressas

A lista abre em **Na fila**, mostrando somente etiquetas ainda não marcadas como impressas. Após o Windows confirmar o envio de cada arquivo, o aplicativo salva a marcação e remove essa etiqueta da fila principal e da seleção. Falhas ou envios sem confirmação não recebem a marcação. Essa marca automática corresponde ao envio aceito pelo Windows; confira o resultado físico na impressora.

Em **Já impressas**, os arquivos continuam disponíveis para visualizar, selecionar e imprimir novamente. **Todas** reúne as duas listas. A seleção é limpa ao trocar de lista para evitar imprimir arquivos que ficaram escondidos na outra lista.

Também é possível selecionar arquivos e usar **Marcar como impressas**, sem enviar nada à impressora. **Voltar para a fila** desfaz a marcação, preservando os arquivos e o histórico de envios. A marcação persiste ao fechar o aplicativo ou reimportar conteúdo idêntico. Envios anteriores registrados como aceitos são reconhecidos na primeira migração desta funcionalidade.

Validação desta alteração fica com o usuário: reinicie o aplicativo, marque uma etiqueta como impressa, confira sua saída de **Na fila**, encontre-a em **Já impressas** e use **Voltar para a fila**. O agente não executou testes, build, aplicativo nem impressão.

## Histórico e andamento em janelas

Os dois cartões de histórico foram removidos da tela principal. O botão **Histórico** abre uma janela com as abas **Arquivos adicionados** e **Impressões**, registros compactos e detalhes de problemas recolhidos.

A abertura dos arquivos, preparação das visualizações e impressão aparecem numa janela de **Andamento**, aberta ao receber o primeiro progresso da operação. **Continuar em segundo plano** ou fechar a janela não cancela a tarefa. O botão **Andamento** permite reabrir a janela a qualquer momento; a conclusão permanece disponível até o usuário fechar. As ações de parar preparação e próximos envios continuam dentro dessa janela.

O agente não executou testes, build ou aplicativo nesta revisão. Valide manualmente os botões **Histórico** e **Andamento**, incluindo minimizar e reabrir durante uma tarefa.

Decisões e limitações da renderização: [ARQUITETURA.md](./ARQUITETURA.md).
