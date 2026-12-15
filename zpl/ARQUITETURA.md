# Etapa 1 — Arquitetura e decisões técnicas

Projeto criado diretamente em `C:\projetos-pessoal\execicio\zpl`, sem subpasta adicional. Esta etapa documenta a proposta; implementação e instalação de dependências aguardam confirmação.

## Stack e dependências propostas

- Electron + TypeScript: processo principal, acesso a disco, banco e impressão.
- React + Vite + Tailwind CSS: interface com temas claro/escuro.
- `yauzl`: leitura de ZIP por streaming, incluindo arquivos aninhados.
- `node:sqlite`: metadados, importações, configurações e histórico, utilizando o SQLite incluído no runtime Node/Electron. Decisão validada na etapa de importação para evitar recompilação de módulo nativo externo.
- `pdfjs-dist`: visualizador PDF interno com worker local.
- `zod`: validação dos contratos IPC e configurações.
- `electron-builder`: instalador NSIS e executável portátil Windows.
- `node:test` + `tsx`: verificações dos serviços; SHA-256, TCP e arquivos com módulos nativos do Node.

Versões serão fixadas no lockfile durante a implementação, após verificar compatibilidade com Electron.

## Estrutura

```text
src/
  main/
    services/
      ZipService.ts
      StorageService.ts
      ZplService.ts
      PdfService.ts
      PrinterService.ts
    ipc/
    database/
  preload/
  renderer/
    components/
    pages/
    hooks/
  shared/types/
```

O processo principal concentra regras, validação, duplicidade e filas. O renderer apresenta dados e chama operações específicas pelo preload. Usar `contextIsolation: true`, `nodeIntegration: false`, sandbox, CSP e bloqueio de navegações externas. Validar origem e argumentos de cada IPC; não expor acesso genérico a arquivos ou execução de comandos.

## Estratégia ZPL → PDF

Decisão atual: usar o Labelary online, com envio do conteúdo autorizado pelo usuário, fila conservadora e cache persistente. A proposta inicial de motor local depende de licença on-premise e não foi implementada. A disponibilidade, licença e eventual runtime do fornecedor precisam ser resolvidos antes de distribuir uma versão offline completa.

O serviço de conversão mantém o cliente Labelary separado da fila e do cache. A opção online foi autorizada explicitamente e pode converter após importar, conforme a configuração visível na interface. Ela transmite o conteúdo das etiquetas e depende de rede, limites e disponibilidade do serviço. O contrato e a política de limites estão em `docs/labelary-contract.md`.

Preservar os bytes originais, inclusive downloads gráficos anteriores a `^XA`. Validar `~DG`, `^XG`, Z64, fontes, orientação e múltiplos formatos com amostras reais antes de declarar compatibilidade. A sintaxe válida não garante fidelidade visual. Comando visual não suportado, recurso ausente ou diagnóstico de incompatibilidade bloqueia a conversão e registra erro; não publicar uma prévia silenciosamente incompleta. Usar uma lista conservadora de comandos validados, pois renderizadores podem ignorar comandos desconhecidos.

Dimensões e DPI são explícitos. Cache por SHA-256 do conteúdo + dimensões + DPI + versão/configuração do motor. Preservar todas as páginas quando um TXT contém várias etiquetas. PDF.js somente exibe o PDF; não interpreta ZPL.

Sem o motor local disponível, importação, persistência e envio ZPL direto funcionam offline; conversão nova e impressão/exportação de PDF ficam indisponíveis, exceto para PDFs já armazenados. Não prometer renderização offline integral sem validar o motor licenciado.

Fontes: [documentação e compatibilidade Labelary](https://labelary.com/docs.html), [opções de execução e API](https://labelary.com/service.html), [manual ZPL Zebra](https://www.zebra.com/content/dam/support-dam/en/documentation/unrestricted/guide/software/zpl-zbi2-pg-en.pdf).

## Segurança e persistência

ZIPs serão lidos por streaming, com limites configuráveis de profundidade, número de entradas, bytes por entrada, bytes totais efetivamente descompactados e razão de compressão. Orçamento compartilhado entre todos os ZIPs aninhados. Rejeitar caminhos absolutos, travessia, links simbólicos e nomes inválidos no Windows. Não executar arquivos extraídos.

TXT e cache PDF ficam na pasta escolhida. SQLite e configurações ficam em `app.getPath('userData')`. Tabelas: etiquetas, importações, vínculo importação/etiqueta, conversões e trabalhos de impressão. Hash único identifica conteúdo; vínculo preserva histórico de reimportações.

Gravar sem sobrescrita com criação exclusiva. Registrar operações pendentes e reconciliar arquivos/banco na inicialização: transação SQLite não torna escrita em disco atômica. Arquivos ausentes serão sinalizados. Temporários serão removidos ao terminar ou na recuperação após interrupção.

## Impressão e exportação

ZPL direto: fila TCP com timeout; RAW para impressoras instaladas exige integração com o spooler Windows, a ser validada. Transmitir bytes originais, sem alterar `^PQ` silenciosamente; cópias repetem o trabalho e respeitam quantidades já presentes no ZPL, com informação clara na interface.

PDF: janela Electron isolada com documento local e impressora selecionada. Registrar envio ao spooler separadamente de confirmação física, que não é garantida. Exportação usa criação exclusiva e nomes únicos, preservando tamanho das páginas.

## Verificação desta etapa

Requisitos lidos e pasta raiz verificada. Nenhum código executável ou teste foi criado nesta etapa. A decisão pendente para a implementação da conversão é a disponibilidade do motor Labelary licenciado para uso local.
