const express = require('express');
const cors = require('cors');
const puppeteer = require('puppeteer');
const JSZip = require('jszip');
const Docxtemplater = require('docxtemplater');
const PizZip = require('pizzip');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// health-check
app.get('/', (_, res) => res.send('SEO-LLM backend OK'));

// analisi sito
app.post('/analyze', async (req, res) => {
  const { url } = req.body;
  if (!url) return res.status(400).json({ error: 'URL mancante' });

  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });

    const data = await page.evaluate(() => {
      const title = document.querySelector('title')?.innerText || '';
      const desc = document.querySelector('meta[name="description"]')?.content || '';
      const h1 = Array.from(document.querySelectorAll('h1')).map(h => h.innerText.trim()).join(' | ');
      const services = Array.from(document.querySelectorAll('main, section')).slice(0, 3).map(s => s.innerText.trim().substring(0, 300)).join('\n');
      return { title, description: desc, h1, servicesSnippet: services };
    });

    await browser.close();
    res.json({ ...data, url });
  } catch (err) {
    if (browser) await browser.close();
    console.error(err);
    res.status(500).json({ error: 'Scraping fallito', details: err.message });
  }
});

// genera docx
app.post('/generate', async (req, res) => {
  const { template, data } = req.body; // template: 'offerta-b2b' | 'allegato-a' | ...
  const tplPath = path.join(__dirname, 'templates', `${template}.docx`);
  if (!fs.existsSync(tplPath)) return res.status(404).json({ error: 'Template non trovato' });

  const content = fs.readFileSync(tplPath);
  const zip = new PizZip(content);
  const doc = new Docxtemplater(zip, { paragraphLoop: true, linebreaks: true });
  doc.render(data);
  const buf = doc.getZip().generate({ type: 'nodebuffer' });

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  res.setHeader('Content-Disposition', `attachment; filename=${template}.docx`);
  res.send(buf);
});

app.listen(PORT, () => console.log(`Backend listening on ${PORT}`));