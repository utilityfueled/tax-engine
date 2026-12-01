import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import path from 'node:path';
export const ORIGINAL_SHA='24b4c39116ccb6712a96ad5ab23c301f578ab28c943367cac385e866f96ce9cc';
export const CANDIDATE_SHA='4c42ebf6dfbc0fff07c8776b289fef3e9b7673cec2b14c950e5126380a4feb60';
const hash=value=>createHash('sha256').update(value).digest('hex');
export function derive(original){
 assert.equal(typeof original,'string');assert.equal(hash(original),ORIGINAL_SHA);
 const candidate=original
  .replace(' known={};parsed={};active=set();',
   " # Negative-only literal filters; any hit retains the original ordered scanner.\n text_absence_filter=re.compile('|'.join(re.escape(m) for m in markers))\n byte_absence_filter=re.compile(b'|'.join(re.escape(v) for v in sorted({v for variants,ascii_numeric,numeric_value in compiled for v in variants})))\n known={};parsed={};active=set();")
  .replace(' def scan_bytes(data,label,spans=()):\n',' def scan_bytes(data,label,spans=()):\n  if len(data)<=4096 and byte_absence_filter.search(data) is None:return\n')
  .replace("  require(not any(m in s for m in markers),'private-marker')","  require(text_absence_filter.search(s) is None,'private-marker')");
 assert.equal(hash(candidate),CANDIDATE_SHA);return candidate;
}
export function compoundMode(environment,event){
 const enabled=value=>{assert.ok(value===undefined||value==='false'||value==='true');return value==='true';};
 const mode=enabled(environment);assert.equal(mode,enabled(event));return mode;
}
export function helperPlan(original,work,compound){
 assert.ok(path.isAbsolute(original)&&path.isAbsolute(work));assert.equal(typeof compound,'boolean');
 const candidate=path.join(work,'compound-helper.py');assert.notEqual(candidate,original);
 return {paths:{A:original,B:compound?candidate:original},hashes:{A:ORIGINAL_SHA,B:compound?CANDIDATE_SHA:ORIGINAL_SHA}};
}
