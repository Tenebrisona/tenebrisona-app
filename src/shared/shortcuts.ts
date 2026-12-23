export interface Shortcut {
  /** As they are printed on the buttons. */
  keys: readonly string[]
  action: string
}

/** Every single-key shortcut of the session. The screens bind these keys, and any list of shortcuts reads them from here. */
export const SESSION_SHORTCUTS = {
  level1: { keys: ['Q'], action: 'Mythos Meter I, Investigação' },
  level2: { keys: ['W'], action: 'Mythos Meter II, Presságio' },
  level3: { keys: ['E'], action: 'Mythos Meter III, Encontro' },
  vacuum: { keys: ['V'], action: 'Ligar ou desligar o Vácuo' },
  push: { keys: ['R'], action: 'Forçar a Rolagem: segure enquanto os dados rolam' },
  pushSuccess: { keys: ['S'], action: 'Sucesso na rolagem, enquanto R está segurado' },
  pushFail: { keys: ['F'], action: 'Falha na rolagem, enquanto R está segurado' },
  effects: { keys: ['1', '2', '3', '4', '5', '6', '7', '8', '9'], action: 'Tocar um dos nove primeiros efeitos à vista' },
  /** F9 and up belong to the window and to the system. */
  scenes: { keys: ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8'], action: 'Iniciar ou cancelar uma das oito primeiras cenas, no Ao Vivo' },
  cancelScene: { keys: ['Esc'], action: 'Cancelar a cena em curso, no Ao Vivo' },
  nextTrack: { keys: ['N'], action: 'Próxima faixa da playlist, no Ao Vivo' }
} as const satisfies Record<string, Shortcut>
