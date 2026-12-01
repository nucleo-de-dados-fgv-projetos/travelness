# Travelness

Prestação de contas de viagens a partir de fotos de cupons fiscais.

Você fotografa o cupom, o app lê **valor, data, CNPJ, estabelecimento e chave de acesso**,
classifica em **alimentação / combustível / transporte / outros** e entrega dois produtos:

1. **Planilha Excel** no layout de prestação de contas (seções A/B/C, fechamento, dados
   bancários e campos de assinatura) + uma aba tabular com um cupom por linha.
2. **PDF** com capa, resumo por categoria, índice e **todas as páginas de cada
   comprovante** — recibo de app traz trajeto, pagamento e tributos em folhas
   separadas, e a prestação de contas precisa do documento inteiro.

## 👉 Usar agora

**<https://nucleo-de-dados-fgv-projetos.github.io/travelness/>**

Abra no celular e toque em *Adicionar à tela de início*. Vira um app com ícone próprio,
funciona offline e **os cupons ficam no seu aparelho** — nada é enviado para servidor nenhum.

---

## As duas versões

O mesmo código roda de dois jeitos, a partir das mesmas fontes em `src/`:

| | **App estático** (`docs/`) | **Servidor** (Flask) |
|---|---|---|
| Onde roda | navegador do celular | sua máquina / rede local |
| Onde ficam os dados | IndexedDB, no aparelho | SQLite, em `data/` |
| OCR | PaddleOCR no aparelho (Tesseract.js de reserva) | PaddleOCR (Tesseract de reserva) |
| Planilha e PDF | gerados no navegador | gerados no servidor |
| Enviar | menu de compartilhar do aparelho (WhatsApp, e-mail…) | o mesmo, ou e-mail por SMTP |
| Instalação | nenhuma (1º uso baixa ~31 MB de modelos, depois funciona offline) | Python (+ Tesseract opcional) |

Os dois são independentes. Se você usar só o app estático, nunca precisa ligar o servidor —
só perde o OCR rápido e o e-mail por SMTP. Compartilhar funciona sem servidor, pelo menu do
aparelho (veja *Compartilhar e enviar*, abaixo).

**Os dois juntos:** em *Ajustes*, informe o endereço do servidor (ex.: `http://192.168.0.12:5000`).
Quando ele estiver no ar, o app manda o OCR para lá e volta a ler no aparelho sozinho se o
servidor não responder.

---

## Publicando no GitHub Pages

Já está pronto para isso. Em **Settings → Pages → Source**, escolha **main / `/docs`**.
O app fica em `https://<usuário>.github.io/<repo>/`.

Tudo em `docs/` usa caminhos relativos justamente para funcionar nesse subdiretório.
Para republicar depois de mexer na interface:

```bash
./build.sh && git add docs static && git commit -m "atualiza app" && git push
```

---

## Rodando o servidor (opcional)

```bash
pip install -r requirements.txt
sudo apt-get install -y tesseract-ocr tesseract-ocr-por poppler-utils
python app.py          # http://localhost:5000
```

Para o app do GitHub Pages poder falar com ele, o servidor precisa aceitar aquela origem:

```bash
ALLOWED_ORIGINS=https://nucleo-de-dados-fgv-projetos.github.io python app.py
```

### E-mail por SMTP (opcional)

Só é preciso se você quiser que o servidor envie sozinho, sem abrir o programa de e-mail.
Copie `.env.example` para `.env`, preencha e exporte:

```bash
set -a; source .env; set +a; python app.py
```

No Gmail use uma **senha de app**, não a senha da conta.

---

## Planilha (modelo FGV)

A aba **RELATÓRIO DESPESAS** segue o formulário oficial "Prestação de Contas de Viagens" da FGV
(`tabela_Reembolso.xlsx`): logo da Fundação Getulio Vargas, faixas cinza, campos verde-claros, Calibri 10,
moldura média e as seções Táxi (A), Combustível (B), Extra Refeição/Hotel/Estacionamento/Outros (C),
Dados Bancários, Fechamento, Autorização e Notas. Cada seção tem as linhas do modelo (5, 4 e 13) e
cresce se houver mais cupons. Em Combustível, o trecho percorrido (Origem e Destino) vem dos campos de
mesmo nome da tela do cupom, o consumo é o total de litros do cupom (ou km ÷ 7) e o valor do litro sai
de valor ÷ litros, então o reembolso é o valor do cupom. A aba **Cupons (dados)**
continua com todos os campos lidos. O CSV e o HTML do compartilhamento saem do mesmo layout
(`src/xlsx.js`: `buildMain`, `buildCsvLayout`, `buildHtmlLayout`).

## Comprovante da rota (combustível)

No cupom de combustível, o trecho tem **origem, paradas e destino**:

- **Usar o endereço do posto (da nota)**, abaixo da origem: busca o endereço do posto pelo CNPJ da nota
  (BrasilAPI, com os dados da Receita Federal) e põe na origem. Sem CNPJ (ou sem resposta), usa o
  endereço do cabeçalho do texto lido da nota.
- **Adicionar parada**: quantas precisar, na ordem do caminho (B, C…). Para ida e volta, ponha o destino
  como parada e repita a origem no destino. Na planilha, as paradas entram no destino, como
  "Campinas, SP (via Jundiaí, SP)".

Abaixo, o bloco **Comprovante da rota**:

- **Gerar mapa da rota**: acha cada endereço, traça a rota de carro passando pelas paradas e desenha a
  imagem (mapa, pontos A, B, C…, nomes, km e tempo). Os **km rodados** são preenchidos com a distância
  da rota, se o campo estiver vazio; se você já tiver digitado outro valor, ele é mantido. Precisa de
  internet. A busca de endereço tenta, nesta ordem: o CEP (AwesomeAPI, que devolve o ponto do CEP), o
  texto como foi escrito e uma versão simplificada (abreviações por extenso, sem CEP nem bairro) no
  Nominatim do OpenStreetMap, a busca por rua + cidade + UF, o Photon (tolerante a erros de digitação),
  só a rua e, por último, o centro da cidade, com aviso de que o ponto é aproximado. A rota sai do OSRM
  (com o servidor da FOSSGIS de reserva) e o mapa, dos blocos do OpenStreetMap, com a atribuição na
  imagem. São serviços gratuitos de uso leve; se o volume crescer muito, troque por um serviço pago em
  `src/rota.js`.
- **Anexar print**: alternativa, por exemplo para quem prefere o Google Maps. O link "Abra a rota" abre
  a mesma rota no Google Maps, com as paradas (no celular, no app); tire um print e anexe. Se o campo
  **Km rodados** estiver vazio, o leitor de texto do app procura os km no print, como em
  "1 h 15 min (95,7 km)", e preenche o campo para você conferir.

A imagem é gravada na hora, junto do cupom, e vai para o **PDF numa página própria, logo depois do
cupom**, com o trecho (com as paradas), os km e de onde veio (mapa gerado ou print). "Remover" apaga a
imagem.

**Ao exportar, o mapa entra sempre.** Ao abrir a tela Exportar, antes de montar os arquivos, o app gera
sozinho o mapa de todo cupom de combustível que tenha origem e destino e ainda não tenha mapa nem
print (preenchendo os km vazios com a distância da rota). No alto da tela, o quadro **Mapas das rotas
no PDF** mostra cupom por cupom se o mapa está pronto (e com quantos km) ou por que não está (sem origem
e destino, endereço não encontrado, sem internet), com atalho para abrir o cupom e para tentar de novo. Só existe no app do GitHub Pages; a versão com servidor Flask não mostra esses recursos.

Por que não o mapa do Google gerado pelo app: exigiria uma chave paga da Google Maps Platform (projeto
no Google Cloud com conta de faturamento), e os termos do Google limitam guardar as imagens do mapa.

## Compartilhar e enviar

**Baixar arquivos.** "Planilha (Excel)" e "PDF das notas" montam os arquivos na hora, com os dados
atuais, e o nome de cada download leva a data e a hora ("… (gerado 30-11 21h12).pdf"). No celular, baixar
de novo com o mesmo nome criava "arquivo (1).pdf", "arquivo (2).pdf"…, e era fácil abrir uma versão antiga
na pasta Downloads. Os arquivos que vão pelo menu de compartilhar seguem com o nome sem horário.

Exportar tem dois botões que abrem o menu do aparelho: **Enviar por e-mail** (Gmail, Outlook…) e
**Compartilhar por WhatsApp**. Os arquivos são montados ao abrir a tela, porque o navegador só abre o
menu enquanto o toque ainda é recente. Nada é baixado automaticamente.

**Planilha.** O Chrome, o Edge e o Samsung Internet recusam qualquer arquivo de planilha (.xlsx, .xls,
.ods) no menu de compartilhar ("Permission denied"); só deixam passar PDF, imagem, áudio, vídeo e texto
(CSV, TXT, HTML). Por isso a planilha vai **formatada em HTML** (cores, logo, mesclas e valores; abre no
navegador do celular e no Excel do computador por "Abrir com → Excel"), e **o PDF leva a planilha Excel
dentro** (anexo do próprio PDF: no Adobe Acrobat Reader do computador o painel "Anexos" abre sozinho e
há um clipe clicável na capa; no celular e no navegador esse anexo não aparece). A `.xlsx` formatada
fica em *Baixar arquivos*.

- **Enviar por e-mail** leva o PDF, a planilha HTML e um **print de como abrir a planilha Excel que está
  dentro do PDF** (`como-abrir-a-planilha.png`: a caixa do anexo na capa, com o clipe circulado e "clique
  duas vezes"; o app escreve nele o nome da planilha da viagem), com o assunto e o texto no corpo (o Gmail
  e o Outlook aceitam vários anexos de uma vez). O texto avisa que a planilha Excel está dentro do PDF e
  como abrir; o print vai como anexo porque o corpo do e-mail que sai pelo menu do aparelho é só texto.
- **Compartilhar por WhatsApp** envia em **3 etapas**, um item por vez: o texto, o PDF e a planilha
  HTML. O WhatsApp do celular descarta os arquivos quando recebe dois ou mais documentos juntos (fica só
  o texto, ou "mensagem vazia"), e ignora o texto quando recebe um documento; um item por vez ele
  aceita. O primeiro toque já abre o menu com o texto; depois, cada etapa tem o seu botão. Em todas,
  escolha a mesma conversa (a partir da segunda, ela aparece no topo do menu).

No Safari e nos navegadores do iPhone a planilha vai como `.xlsx` de verdade, no lugar do HTML. Se o
aparelho recusar o HTML, vai um CSV no layout da planilha.

**Sem menu de compartilhar** (alguns computadores): o botão do WhatsApp baixa os arquivos e abre a
conversa com o texto; arraste os arquivos para ela.

**Texto.** Sai da descrição da viagem (projeto, período, motivo, centro de custo), dos totais por
categoria, do adiantamento e dos seus dados (nome e dados bancários; o CPF fica de fora). Linha cujos
dados estiverem vazios some sozinha. Está em `src/mailkit.js` (`DEFAULT_BODY`).

---

## Estrutura

```
src/                  fontes do front-end (as duas versões saem daqui)
  ui.jsx                interface React
  mailkit.js            texto do compartilhamento e utilidades de entrega
  backend.server.js     conversa com o Flask
  backend.local.js      IndexedDB + OCR + exportadores, tudo no navegador
  store.js              persistência IndexedDB
  ocr-parse.js          extração dos campos (porte fiel de ocr.py)
  ocr-engine.js         rotas de OCR: servidor → PaddleOCR → Tesseract.js
  paddle-ocr.js         PaddleOCR (PP-OCRv6) via onnxruntime-web
  pdf-read.js           texto e páginas de PDF (pdf.js, carregado sob demanda)
  xlsx.js  pdf.js       geradores no navegador
docs/                 app estático publicado (gerado por build.sh)
static/ templates/    versão servidor
docs/models/           modelos ONNX do PaddleOCR (usados pelo app e pelo servidor)
app.py db.py ocr.py paddle_ocr.py exporters.py mailer.py    backend Flask
build.sh build-docs.mjs                        compilação
```

`src/ocr-parse.js` é um porte linha a linha de `ocr.py`. Existe um teste de paridade: os dois
devem extrair exatamente os mesmos campos do mesmo texto — se você mexer em um, mexa no outro.

### Compilando

```bash
./build.sh            # gera static/app.js e docs/index.html
DEV=1 ./build.sh      # sem minificar, com sourcemap
```

Precisa de Node só para compilar. Os arquivos gerados estão commitados, então quem só quer
usar o app não precisa de nada.

---

## Como o OCR decide

**Leitura do texto.** Fotos passam pelo **PaddleOCR (PP-OCRv6 small)**, uma rede treinada
para texto em foto — inclinado, amassado, com sombra. Num teste com 11 cupons fotografados
ele acertou o valor em 10 (o 11º tinha o total cortado na foto e foi marcado "a conferir");
o Tesseract acertou 3. No celular ele roda com onnxruntime-web; os modelos ficam em
`docs/models/` e o service worker os guarda no primeiro uso. Se o Paddle não carregar
(navegador antigo, sem internet na primeira vez), o app cai para o Tesseract.js sozinho.
PDF com camada de texto (Uber, 99) não passa por OCR: o texto é lido direto do arquivo.


| Campo | Como é obtido |
|---|---|
| Valor | linhas com `TOTAL`, `VALOR A PAGAR`, `VALOR TOTAL`…, por prioridade. Ignora tributos, troco, subtotal e desconto. Formas de pagamento (dinheiro, cartão, PIX) só entram se nada melhor existir |
| Data/hora | prioriza linhas com `EMISSÃO`/`DATA`; aceita `dd/mm/aaaa` e `12 de jul de 2026`; descarta datas impossíveis |
| CNPJ | validado por dígito verificador; se faltar, extraído da chave de acesso |
| Chave de acesso | 44 dígitos com modelo 55/65/59 |
| Categoria | dicionário ponderado de termos (posto, litros, Uber, taxímetro, restaurante…) com desempate |
| Descrição | refeição pela hora (café/almoço/lanche/jantar), app de transporte pelo nome, "Abastecimento" para combustível |

| Categoria | `alimentacao`, `combustivel`, `transporte`, `estacionamento`, `outros` — estacionamento cobre recibo e cupom fiscal (Estapar, zona azul, valet, garagem) |

Cada cupom recebe uma **confiança de 0 a 1**. Abaixo de 0,75, faltando valor/data, com o total
sem rótulo ("maior valor do cupom") ou com o valor do total cortado, ele
ganha o selo laranja **"a conferir"**, com filtro próprio e aviso na exportação.

**Toda leitura passa por conferência humana.** Depois de cada envio o app abre a fila de
conferência mostrando a foto ao lado dos campos extraídos. Isso não é excesso de zelo: medimos
que o Tesseract às vezes lê `13,50` como `13,56` — troca um dígito nos centavos — e relata
confiança alta ao fazer isso. Testamos limiar global, nitidez prévia, confiança média do
motor e dupla leitura com layouts diferentes; nenhum desses sinais separa de forma confiável
o acerto do erro. Num documento financeiro, valor errado passando calado é pior do que um
toque a mais, então a confirmação é o caminho normal — com "Conferir o resto depois" para
quem está com pressa.

Duplicatas são bloqueadas por três critérios: imagem idêntica (SHA-256), chave de acesso
repetida ou mesmo CNPJ + data + valor.

---

## Limites conhecidos

- **A câmera só liga em HTTPS.** No GitHub Pages isso já é verdade. Se você servir pelo Flask
  em rede local (`http://192.168…`), o botão "Fotografar" abre a galeria em vez da câmera —
  use um túnel (`cloudflared`, `ngrok`) se precisar da câmera por ali.
- **Os dados do app estático vivem no navegador.** Limpar os dados do site apaga os cupons.
  Exporte a planilha e o PDF ao fim de cada viagem; é para isso que eles existem.
- **O servidor não tem autenticação.** Para uso pessoal na rede local tudo bem; antes de expor
  na internet, ponha um proxy com login na frente.
- **iOS tem cota de armazenamento menor** e pode descartar os dados de sites pouco usados.
  Instalar na tela de início reduz bastante esse risco.

---

## API do servidor

| Método | Rota | O quê |
|---|---|---|
| `GET` | `/api/health` | diz se o OCR e o e-mail estão disponíveis |
| `POST` | `/api/ocr` | lê um cupom e devolve os campos, sem gravar (usado pelo app estático) |
| `POST` | `/api/send` | recebe arquivos prontos e envia por e-mail (usado pelo app estático) |
| `GET/PUT` | `/api/profile` | dados do usuário |
| `GET/POST` | `/api/trips` | listar / criar viagem |
| `GET/PUT/DELETE` | `/api/trips/<id>` | viagem + cupons |
| `POST` | `/api/trips/<id>/receipts` | upload (multipart) ou lançamento manual (JSON) |
| `PUT/DELETE` | `/api/receipts/<id>` | editar / excluir cupom |
| `GET` | `/api/trips/<id>/export.xlsx` · `.pdf` | os dois produtos |

As três primeiras aceitam CORS, limitado por `ALLOWED_ORIGINS`.
