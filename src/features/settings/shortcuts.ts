export interface ShortcutGroup {
  /** Where the keys work. */
  title: string
  /** `keys` are shown one by one, in this order. */
  items: { keys: string[]; action: string }[]
}

/** Checked by hand against the code: a key that changes there has to change here too. */
export const SHORTCUTS: ShortcutGroup[] = [
  {
    title: 'Em todo o app',
    items: [{ keys: ['Esc'], action: 'Fecha a janela que está por cima. Fora de uma investigação, volta ao menu principal.' }]
  },
  {
    title: 'Na investigação',
    items: [
      { keys: ['Q', 'W', 'E'], action: 'Tensão: Investigação, Presságio ou Encontro' },
      { keys: ['V'], action: 'Liga e desliga o Vácuo' },
      { keys: ['1 a 9'], action: 'Dispara os nove primeiros efeitos à vista' },
      { keys: ['Setas'], action: 'Esquerda e direita trocam a aba em foco no Preparo' }
    ]
  },
  {
    title: 'Só no Ao Vivo',
    items: [
      { keys: ['F1 a F8'], action: 'Inicia ou cancela uma das oito primeiras cenas' },
      { keys: ['Esc'], action: 'Cancela a cena em andamento' },
      { keys: ['N'], action: 'Próxima faixa da playlist' }
    ]
  }
]
