// Colours for nginx settings. Written for Pata: the grammar that Shiki carries is under the GPL, which doesn't fit here.
const number = { match: String.raw`(?<![\w./:-])\d+(?:\.\d+)?(?:ms|[smhdwMykKgG])?(?![\w./:-])`, name: 'constant.numeric.nginx' };
export default [{
  name: 'nginx', displayName: 'Nginx', scopeName: 'source.nginx', patterns: [{ include: '#all' }],
  repository: {
    all: { patterns: [{ include: '#comment' }, { include: '#location' }, { include: '#statement' }, { match: '[{}]', name: 'punctuation.section.block.nginx' }] },
    comment: { match: '(?<![^\\s;{}])#.*$', name: 'comment.line.number-sign.nginx' },
    // location ~* \.php$ {
    location: { begin: String.raw`\b(location)\s+(?:(=|~\*?|\^~)\s*)?`, beginCaptures: { 1: { name: 'keyword.control.nginx' }, 2: { name: 'keyword.operator.nginx' } }, end: String.raw`(?=\s\{|\{\s*$|;)`, patterns: [{ include: '#values' }, { match: String.raw`(?:[^\s{;]|\{(?!\s*$))+`, name: 'string.regexp.nginx' }] },
    // server {    listen 443 ssl;
    statement: { begin: String.raw`(?<![^\s;{}])(?:(events|http|https|mail|map|server|stream|types|upstream|geo|if|limit_except|split_clients)(?=[\s{])|([A-Za-z_][\w-]*))`, beginCaptures: { 1: { name: 'keyword.control.nginx' }, 2: { name: 'entity.name.function.nginx' } }, end: ';|(?=[{}])', patterns: [{ include: '#comment' }, { include: '#values' }] },
    values: { patterns: [
      { begin: '"', end: '"', name: 'string.quoted.double.nginx', patterns: [{ match: '\\\\.', name: 'constant.character.escape.nginx' }, { include: '#variable' }] },
      { begin: "'", end: "'", name: 'string.quoted.single.nginx', patterns: [{ match: '\\\\.', name: 'constant.character.escape.nginx' }, { include: '#variable' }] },
      { include: '#variable' }, number,
      { match: String.raw`(?<![\w-])(?:on|off|any|all|default_server|ssl|http2|last|break|redirect|permanent)(?![\w-])`, name: 'constant.language.nginx' },
      { match: String.raw`(?<=\s)(?:!?~\*?|!?=|!?-[fdex])(?=\s)`, name: 'keyword.operator.nginx' },
    ] },
    variable: { match: String.raw`\$(?:\{\w+\}|\w+)`, name: 'variable.other.nginx' },
  },
}];
