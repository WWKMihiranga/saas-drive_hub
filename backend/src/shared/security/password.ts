import { Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';

/**
 * Spring Security's DelegatingPasswordEncoder with bcrypt (strength 10, `$2a$`), so hashes written
 * by either backend verify in the other: "{bcrypt}$2a$10$...". `{noop}` is understood too.
 */
@Injectable()
export class PasswordEncoder {
  encode(raw: string): string {
    if (Buffer.byteLength(raw, 'utf8') > 72) throw new Error('password cannot be more than 72 bytes');
    return '{bcrypt}' + bcrypt.hashSync(raw, bcrypt.genSaltSync(10)).replace(/^\$2b\$/, '$2a$');
  }

  matches(raw: string, encoded: string): boolean {
    const m = /^\{([^}]*)\}(.*)$/s.exec(encoded);
    if (!m) throw new Error('There is no PasswordEncoder mapped for the id "null"');
    if (m[1] === 'noop') return raw === m[2];
    if (m[1] !== 'bcrypt') throw new Error(`There is no PasswordEncoder mapped for the id "${m[1]}"`);
    if (Buffer.byteLength(raw, 'utf8') > 72) return false;
    if (!/^\$2[abxy]?\$\d\d\$[./A-Za-z0-9]{53}$/.test(m[2])) return false;
    return bcrypt.compareSync(raw, m[2].replace(/^\$2[axy]\$/, '$2b$'));
  }
}
