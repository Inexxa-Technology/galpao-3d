
import express from 'express';
import { carregarPrateleirasDoExcel } from '../layout/layoutGenerator.js';

const router = express.Router();

router.get('/', async (req, res) => {
    try {
        const mapa = await carregarPrateleirasDoExcel();

        const prateleiras = Array.from(mapa.values());

        res.json({
            total: prateleiras.length,
            prateleiras
        });

    } catch (error) {
        console.error('Erro ao buscar prateleiras:', error.message);

        res.status(500).json({
            erro: 'Não foi possível carregar as prateleiras.'
        });
    }
});

export default router;

