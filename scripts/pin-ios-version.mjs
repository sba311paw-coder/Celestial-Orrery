// Runs after "cap sync": Capacitor writes only the major version (.v16) into Package.swift,
// so put the full Xcode deployment target (16.4) back.
import { readFileSync, writeFileSync } from 'node:fs';

const PACKAGE = 'ios/App/CapApp-SPM/Package.swift';
const target = readFileSync('ios/App/App.xcodeproj/project.pbxproj', 'utf8').match(
  /IPHONEOS_DEPLOYMENT_TARGET = ([0-9.]+);/
)?.[1];
const source = readFileSync(PACKAGE, 'utf8');
const platform = /\.iOS\((?:\.v\d+|"[0-9.]+")\)/;
if (!target || !platform.test(source)) {
  throw new Error('pin-ios-version: no iOS version found to set');
}
writeFileSync(PACKAGE, source.replace(platform, `.iOS("${target}")`));
