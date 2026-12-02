/**
 * NIC protection: AES-256-GCM ciphertext (random 12-byte IV prepended, 16-byte tag appended, as
 * Java's Cipher("AES/GCM/NoPadding") wrote it), an HMAC-SHA256 of the normalised NIC for duplicate
 * checks, and a masked display form (2004123••••5). The key (drivehub.pii.key, base64, 32 bytes)
 * lives outside the database; NICs written by the Java backend decrypt here and vice versa.
 */
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { CONFIG } from '../../shared/config/token.js';
import type { AppConfig } from '../../shared/config/config.js';

@Injectable()
export class NicProtector {
  private readonly aes: Buffer;
  private readonly hmac: Buffer;

  constructor(@Inject(CONFIG) config: AppConfig) {
    const base64Key = config.pii.key ?? '';
    const key = Buffer.from(base64Key, 'base64');
    if (key.length !== 32 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64Key)) throw new Error('drivehub.pii.key must be 32 bytes (base64)');
    this.aes = key;
    this.hmac = Buffer.from('nic:' + base64Key, 'utf8');
  }

  static normalise(nic: string): string {
    return nic.replace(/[ \t\n\x0B\f\r]/g, '').toUpperCase();
  }

  encrypt(nic: string): Buffer {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.aes, iv);
    const ct = Buffer.concat([c.update(NicProtector.normalise(nic), 'utf8'), c.final(), c.getAuthTag()]);
    return Buffer.concat([iv, ct]);
  }

  decrypt(data: Buffer): string {
    const iv = data.subarray(0, 12);
    const tag = data.subarray(data.length - 16);
    const ct = data.subarray(12, data.length - 16);
    const d = createDecipheriv('aes-256-gcm', this.aes, iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(ct), d.final()]).toString('utf8');
  }

  hash(nic: string): string {
    return createHmac('sha256', this.hmac).update(NicProtector.normalise(nic), 'utf8').digest('hex');
  }

  /** Keeps all but the last five characters, masks four, keeps the last: 200412345678 -> 2004123••••8. */
  static mask(nic: string): string {
    const n = NicProtector.normalise(nic);
    if (n.length < 6) return '••••';
    return n.substring(0, n.length - 5) + '••••' + n.substring(n.length - 1);
  }
}
