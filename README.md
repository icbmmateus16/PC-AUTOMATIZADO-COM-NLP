<div align="center">
  <img src="assets/icon.png" width="90" alt="Ícone do MAESTRO" />
  <h1>MAESTRO</h1>
  <p><strong>Seu PC no piloto automático.</strong></p>
  <p>App de automação para Linux onde as regras são criadas escrevendo frases em português.</p>

  <p>
    <img src="https://img.shields.io/badge/plataforma-Linux-2dd4ee?style=flat-square" alt="Plataforma Linux" />
    <img src="https://img.shields.io/badge/feito%20com-Electron-7c5cfc?style=flat-square" alt="Electron" />
    <img src="https://img.shields.io/badge/licen%C3%A7a-MIT-34d399?style=flat-square" alt="Licença MIT" />
  </p>
</div>

## O que é

O MAESTRO fica na bandeja do sistema vigiando gatilhos que você definiu: um arquivo novo na pasta de downloads, um horário do dia, o disco enchendo, um app abrindo. Quando o gatilho dispara, ele executa as ações da regra: mover o arquivo, notificar, abrir um programa ou site, rodar um comando.

O diferencial é a forma de criar as regras. Em vez de formulários, você escreve o que quer:

```
quando eu baixar um pdf, mova para Documentos
todo dia às 18:00, abra o spotify
quando o disco passar de 90%, me avise
a cada 30 minutos, me lembre de alongar
quando eu abrir o vs code, abra o youtube
```

O parser entende português puro e funciona 100% offline. Se existir um [Ollama](https://ollama.com) rodando na máquina, ele entra como reforço para frases mais soltas, mas não é obrigatório.

## Recursos

| Recurso | O que faz |
|---|---|
| **Barra mágica** | Escreva a automação em português e confirme a regra montada na hora |
| **Paleta rápida** | `Ctrl+Alt+M` em qualquer lugar do sistema abre um atalho para criar regras e ativar modos |
| **Modos** | Cenas de um clique: "Modo Trabalho" abre seus apps, sites e pastas de uma vez |
| **Regras** | Gatilhos de arquivo, horário, intervalo, app aberto e estado do sistema, todos editáveis |
| **Organizador** | A pasta Downloads se organiza sozinha por categoria, em tempo real |
| **Pulso** | Monitor de CPU, memória, disco, rede, bateria e temperatura com gráficos ao vivo |
| **Histórico** | Linha do tempo de tudo que o app fez, com botão de desfazer para arquivos movidos |
| **Pausa geral** | Suspende todas as automações por 1h, 8h ou até você retomar |
| **Backup** | Exporta e importa regras, modos e configurações em JSON |

## Instalação

Requisitos: Linux com Node.js 20 ou superior.

```bash
git clone https://github.com/icbmmateus16/PC-AUTOMATIZADO-COM-NLP.git
cd PC-AUTOMATIZADO-COM-NLP
npm install
npm start
```

Para gerar um instalador (AppImage e .deb em `dist/`):

```bash
npm run dist
```

Fechar a janela não encerra o app: as automações continuam na bandeja do sistema. Existe uma opção de iniciar junto com o PC, em segundo plano.

## Como o parser funciona

A frase passa por duas etapas em `src/parser.js`:

1. **Separação**: o texto é dividido em gatilho e ações. A vírgula ajuda, mas não é obrigatória, e frases com "e" viram múltiplas ações ("mova para X e me avise").
2. **Interpretação**: expressões regulares extraem o tipo de gatilho (arquivo, horário, intervalo, sistema, processo), pastas conhecidas do XDG, tipos de arquivo por palavra-chave (pdf, imagem, planilha...), dias da semana e as ações correspondentes.

O resultado é uma regra estruturada que o usuário confirma antes de ativar. Alertas de sistema usam histerese e cooldown para avisar uma vez quando o limite é cruzado e rearmar só quando o valor volta ao normal, sem chuva de notificações.

## Arquitetura

```
src/
  main.js     processo principal (janela, bandeja, IPC, paleta global)
  engine.js   motor de automação: watchers, agendador, ações, pausa
  parser.js   português natural -> regras estruturadas
  monitor.js  métricas do sistema lidas direto de /proc e /sys
  store.js    persistência em JSON com gravação atômica e backup
  apps.js     galeria de apps instalados (.desktop)
  xdg.js      pastas reais do usuário (user-dirs.dirs)
  preload.js  ponte segura entre interface e sistema
ui/
  index.html / app.js / style.css   dashboard
  palette.html                      paleta rápida (Ctrl+Alt+M)
tests/
  parser.test.js                    testes do parser (node:test)
```

Sem dependências de runtime além do Electron. O monitor não usa bibliotecas externas, os watchers de pasta usam inotify com fallback automático para polling e os dados ficam em `~/.config/maestro`.

Alguns cuidados de robustez que valem destacar:

- Downloads parciais (`.crdownload`, `.part`) são ignorados e um arquivo só é processado quando o tamanho estabiliza, então nada é movido pela metade.
- Conflito de nome vira `arquivo (1).pdf`, nunca sobrescreve.
- Mover entre partições diferentes funciona (copia e apaga quando o rename falha com `EXDEV`).
- A gravação dos dados é atômica (tmp + rename) e mantém um `.bak` da última versão boa.

## Testes

```bash
npm test
```

Os testes cobrem as frases de exemplo do parser: gatilhos de arquivo, horário com dias da semana, intervalos, métricas de sistema com sustentação e os casos de erro.

## Licença

[MIT](LICENSE)
