import express from 'express';
import { obterArmazens } from '../store/sceneStore.js';

const router = express.Router();

router.get('/', (req, res) => {
    const armazens = obterArmazens();

    res.json({
        total: armazens.length,
        armazens
    });
});

export default router;