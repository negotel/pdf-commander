# Instalador Windows

Na raiz do projeto:

```powershell
npm run dist
```

O comando compila a aplicação e gera um instalador NSIS Windows x64:

`release/Etiquetas-ZPL-Setup-0.1.0-x64.exe`

O instalador permite escolher a pasta de instalação e cria atalhos na área de trabalho e no menu Iniciar. Electron e Node estão incluídos; o computador de destino não precisa de Node.js instalado separadamente. Novas conversões continuam dependendo de internet para acessar o Labelary.

Banco e configurações mantêm o caminho `%APPDATA%/gerenciador-etiquetas-zpl`, compartilhado com a execução em desenvolvimento. TXT e PDFs continuam na pasta escolhida pelo usuário. O instalador não inclui seus arquivos pessoais de etiquetas. Evite abrir o aplicativo instalado e a versão de desenvolvimento simultaneamente.

Feche o aplicativo antes de gerar/instalar uma atualização. Na primeira geração, electron-builder pode baixar ferramentas de empacotamento. O pacote ainda não tem assinatura digital nem ícone personalizado.

O agente apenas configurou o empacotamento: não executou testes, build, geração do instalador ou instalação. Execute o comando e envie qualquer erro apresentado no terminal. Depois valide o instalador e a execução em um Windows sem Node.js.

## Tamanho e transferência

Transfira somente `Etiquetas-ZPL-Setup-0.1.0-x64.exe`. As pastas `node_modules`, `dist` e `release/win-unpacked`, os logs e o arquivo `.blockmap` não são necessários para instalar em outra máquina.

O instalador medido antes da otimização tinha 130.125.435 bytes (cerca de 130 MB). Electron inclui seu próprio navegador e runtime; esse é o principal componente de tamanho. O tamanho e a velocidade de transferência não podem ser atribuídos somente à interface do aplicativo.

A configuração agora mantém somente os idiomas português brasileiro e inglês e deixa React, React DOM e PDF.js como dependências de compilação. Seus recursos necessários continuam incluídos pelo Vite, evitando uma cópia adicional desses pacotes completos no `node_modules` do aplicativo instalado. Fontes, imagens e recursos de PDF não foram removidos.

O novo tamanho ainda não foi medido: a geração fica com o usuário por meio de `npm run dist`. Não foram executados testes nem build pelo agente.
