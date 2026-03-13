const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

// Get all md files in a directory (recursive)
app.post('/api/list', (req, res) => {
  const { dirPath } = req.body;
  
  if (!dirPath) {
    return res.status(400).json({ error: 'dirPath is required' });
  }

  const resolvedPath = path.resolve(dirPath);
  
  if (!fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'Directory not found' });
  }

  const stat = fs.statSync(resolvedPath);
  if (!stat.isDirectory()) {
    return res.status(400).json({ error: 'Path is not a directory' });
  }

  const mdFiles = [];
  
  function scanDir(dir, relativePath = '') {
    const items = fs.readdirSync(dir);
    for (const item of items) {
      if (item.startsWith('.')) continue;
      const fullPath = path.join(dir, item);
      const relPath = path.join(relativePath, item);
      const stat = fs.statSync(fullPath);
      
      if (stat.isDirectory()) {
        scanDir(fullPath, relPath);
      } else if (item.endsWith('.md')) {
        mdFiles.push({
          name: item,
          path: fullPath,
          relativePath: relPath,
          dir: relativePath || '/'
        });
      }
    }
  }
  
  scanDir(resolvedPath);
  res.json({ files: mdFiles, basePath: resolvedPath });
});

// Read a specific md file
app.post('/api/read', (req, res) => {
  const { filePath } = req.body;
  
  if (!filePath) {
    return res.status(400).json({ error: 'filePath is required' });
  }

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }

  if (!filePath.endsWith('.md')) {
    return res.status(400).json({ error: 'Only .md files are allowed' });
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  res.json({ content, fileName: path.basename(filePath) });
});

const PORT = 3001;
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});
