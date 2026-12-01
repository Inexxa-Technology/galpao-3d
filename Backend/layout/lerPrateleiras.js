import readXlsxFile from 'read-excel-file/node'

async function executarLeitura() {
  try {
    const rows = await readXlsxFile('./Prateleiras.xlsx')
    
    // Mostra o objeto inteiro sem ocultar os arrays internos
    console.dir(rows, { depth: null, colors: true })
    
  } catch (error) {
    console.error("Erro detalhado ao ler a planilha:", error.message)
  }
}

executarLeitura()