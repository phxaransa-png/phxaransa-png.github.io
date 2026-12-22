const fs = require('fs');
const path = require('path');

const assetsDir = 'assets';
const outDir = path.join('pages', 'gallery-photos');
const homeBackgroundDirs = [
    path.join(assetsDir, 'home-backgrounds'),
    path.join(assetsDir, 'home-backgrounds-mobile')
];

function generateHomeBackgroundManifests() {
    const manifests = { desktop: [], mobile: [] };

    homeBackgroundDirs.forEach((homeBackgroundDir, index) => {
        if (!fs.existsSync(homeBackgroundDir)) return;

        const filenames = fs.readdirSync(homeBackgroundDir, { withFileTypes: true })
            .filter(entry => entry.isFile() && /\.(jpe?g|png|webp|gif|avif)$/i.test(entry.name))
            .map(entry => entry.name)
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

        manifests[index === 0 ? 'desktop' : 'mobile'] = filenames;

        fs.writeFileSync(
            path.join(homeBackgroundDir, 'manifest.json'),
            `${JSON.stringify(filenames, null, 2)}\n`
        );
        console.log(`${path.basename(homeBackgroundDir)}: ${filenames.length} images`);
    });

    const manifestScript = path.join('js', 'home-background-manifests.js');
    fs.mkdirSync(path.dirname(manifestScript), { recursive: true });
    fs.writeFileSync(
        manifestScript,
        `window.homeBackgroundManifests = ${JSON.stringify(manifests, null, 2)};\n`
    );
}

function readImageDimensions(filePath) {
    const data = fs.readFileSync(filePath);

    if (data.toString('hex', 0, 8) === '89504e470d0a1a0a') {
        return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
    }

    if (data.toString('ascii', 0, 3) === 'GIF') {
        return { width: data.readUInt16LE(6), height: data.readUInt16LE(8) };
    }

    if (data[0] === 0xff && data[1] === 0xd8) {
        const startOfFrameMarkers = new Set([
            0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
            0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
        ]);
        let offset = 2;

        while (offset < data.length) {
            if (data[offset] !== 0xff) {
                offset++;
                continue;
            }

            while (data[offset] === 0xff) offset++;
            const marker = data[offset++];

            if (marker === 0xd9 || marker === 0xda) break;
            if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
            if (offset + 2 > data.length) break;

            const segmentLength = data.readUInt16BE(offset);
            if (startOfFrameMarkers.has(marker) && offset + 7 <= data.length) {
                return {
                    height: data.readUInt16BE(offset + 3),
                    width: data.readUInt16BE(offset + 5)
                };
            }

            offset += segmentLength;
        }
    }

    return { width: null, height: null };
}

if (!fs.existsSync(assetsDir)) {
    console.error(`Folder "${assetsDir}" not found. Run this from the project root.`);
    process.exit(1);
}

generateHomeBackgroundManifests();
fs.mkdirSync(outDir, { recursive: true });

fs.readdirSync(assetsDir, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !homeBackgroundDirs.some(dir => path.basename(dir) === entry.name))
    .forEach(folder => {
        const folderPath = path.join(assetsDir, folder.name);
        const images = fs.readdirSync(folderPath)
            .filter(f => /\.(jpe?g|png|webp|gif|avif)$/i.test(f))
            .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
            .map(file => ({
                file,
                ...readImageDimensions(path.join(folderPath, file)),
                preview: fs.existsSync(path.join(folderPath, 'previews', file))
                    ? `previews/${file}`
                    : file
            }));

        fs.writeFileSync(
            path.join(outDir, `${folder.name}.json`),
            JSON.stringify(images, null, 2)
        );
        console.log(`${folder.name}: ${images.length} images`);
    });
