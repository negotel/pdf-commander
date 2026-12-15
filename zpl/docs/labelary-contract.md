# Contrato da dependência Labelary

Fonte primária: https://labelary.com/service.html e https://labelary.com/faq.html (consulta em 19/10/2026).
Orbit foi consultado para descoberta, mas não retornou correspondência Labelary; a documentação oficial definiu o contrato.

## Requisição usada

`POST https://api.labelary.com/v1/printers/{dpmm}dpmm/labels/{widthInches}x{heightInches}/`

Headers: `Accept: application/pdf`, `Content-Type: application/x-www-form-urlencoded`, `X-Linter: On`.
Corpo: bytes originais do TXT, sem URL encoding, conforme contrato do provedor. Sem autenticação no endpoint gratuito.
Índice de etiqueta omitido para receber todas as páginas. Largura e altura em polegadas; conversão de mm / 25,4. Resoluções: 6, 8, 12 e 24 dpmm.

## Respostas e política local

200: exigir Content-Type PDF e assinatura `%PDF-`. Avisos `X-Warnings` bloqueiam o PDF, exceto registros válidos de cinco campos com mensagem exata `Field without content` e sem comando/parâmetro associados. Campo vazio não desenha conteúdo; o ZPL permanece intacto. Cabeçalho malformado, qualquer outro aviso ou lote com 20 avisos (limite do provedor, que pode ocultar avisos adicionais) mantém o bloqueio. PDF limitado a 32 MiB.
400/413 e demais erros definitivos: registrar falha na etiqueta e continuar o lote.
429/5xx: interpretar `Retry-After` em segundos ou data HTTP. Esperar pelo menos 5/10/20 segundos entre falhas, com até três tentativas totais. Pausar o lote em quota diária, espera longa ou tentativas esgotadas.
Falha de rede/timeout: pausar lote por ao menos 30 segundos, sem tempestade de tentativas.
Timeout: 45 segundos por tentativa, cancelamento pelo usuário por AbortSignal.
Redirecionamentos: rejeitados para não reenviar conteúdo a outro destino.

Limites gratuitos documentados: 3 requisições/s, 5.000/dia, 1 MB de corpo, 50 etiquetas por requisição e 15 polegadas por dimensão. Quantidades `^PQ` contam para o limite de etiquetas. Recursos gráficos e memória do renderizador têm limites adicionais; suas falhas retornadas ficam visíveis.
Proteção local: intervalo de 1,1 s; orçamento de 4.500 tentativas em janela de 24h, persistindo todas as tentativas antes do envio e bloqueios do fornecedor. Consumo de outros aplicativos no IP não é conhecido.

Compatibilidade: pré-validação conservadora e linter do fornecedor; não substituir um comando não suportado nem modificar o conteúdo original. Fidelidade física e equivalência com a impressora permanecem sujeitas à conferência manual.

Nenhuma chamada de conversão, teste, simulação, build ou verificação TypeScript foi executada nesta etapa, conforme instrução do usuário.
