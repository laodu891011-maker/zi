const fs = require('fs');
let content = fs.readFileSync('src/components/views/DownloadPackage.tsx', 'utf8');

// Add imports
const importsToAdd = `
import partitionPlanData from '../../charset/partition_plan.json';
import targetCharsetData from '../../charset/target_charset_3500.json';
import { validatePartition } from '../../partitionValidator';
import { validateCollection, PartManifest } from '../../collectionValidator';
`;
content = content.replace(/import \{.*?\}.*?packageValidator';/, `$&${importsToAdd}`);

// Add state for Collection
const stateToAdd = `
  const [collectionParts, setCollectionParts] = useState<PartManifest[]>([]);
  const [collectionReport, setCollectionReport] = useState<any>(null);
  
  useEffect(() => {
    // Load collection parts from localStorage
    const saved = localStorage.getItem('chocobei_collection_parts_v1');
    if (saved) {
      try {
        const parts = JSON.parse(saved);
        setCollectionParts(parts);
        setCollectionReport(validateCollection(parts));
      } catch (e) {}
    }
  }, []);

  const saveCollectionPart = (manifest: PartManifest) => {
    let newParts = [...collectionParts];
    const existingIndex = newParts.findIndex(p => p.part_index === manifest.part_index);
    if (existingIndex >= 0) {
      if (newParts[existingIndex].package_hash === manifest.package_hash) {
        // EXACT DUPLICATE, ignore
        return;
      } else {
        // CONFLICT - user is overwriting or there's a conflict.
        // For simplicity, we overwrite here, but UI should highlight it.
        newParts[existingIndex] = manifest;
      }
    } else {
      newParts.push(manifest);
    }
    
    setCollectionParts(newParts);
    setCollectionReport(validateCollection(newParts));
    localStorage.setItem('chocobei_collection_parts_v1', JSON.stringify(newParts));
  };
`;
content = content.replace(/const \[stageText, setStageText\] = useState\(''\);/, `$&${stateToAdd}`);

// Replace part_id input with readonly calculation and add Partition Validation state
const partitionLogic = `
  const [partitionReport, setPartitionReport] = useState<any>(null);
  
  useEffect(() => {
    if (fontConfig.package_mode === 'multi_part') {
      const pId = \`part_\${String(partConfig.part_index).padStart(3, '0')}\`;
      setPartConfig(prev => ({...prev, part_id: pId}));
      
      const currentUnicodes = genes.filter(g => g.status === 'completed' && g.unicode).map(g => g.unicode);
      const report = validatePartition(partConfig.part_index, currentUnicodes);
      setPartitionReport(report);
    }
  }, [partConfig.part_index, genes, fontConfig.package_mode]);
`;
content = content.replace(/const \[partConfig, setPartConfig\] = useState\(\{[\s\S]*?\}\);/, `$&${partitionLogic}`);


fs.writeFileSync('src/components/views/DownloadPackage.tsx', content);
console.log('Done script 1');
