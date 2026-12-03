const fs = require('fs');
let content = fs.readFileSync('src/components/views/DownloadPackage.tsx', 'utf8');

const importsToAdd = `
import partitionPlanData from '../../charset/partition_plan.json';
import targetCharsetData from '../../charset/target_charset_3500.json';
import { validatePartition } from '../../partitionValidator';
import { validateCollection, PartManifest } from '../../collectionValidator';
`;

content = content.replace(/} from '\.\.\/\.\.\/packageValidator';/, "} from '../../packageValidator';" + importsToAdd);

fs.writeFileSync('src/components/views/DownloadPackage.tsx', content);
