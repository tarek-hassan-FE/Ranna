import {test} from 'node:test';
import assert from 'node:assert/strict';
import {phoneSchema,joinSchema} from '../lib/vehicle.ts';

test('Egyptian mobile formats normalize to one identity',()=>{
 for(const phone of ['01012345678','٠١٠ ١٢٣٤ ٥٦٧٨','۰۱۰۱۲۳۴۵۶۷۸','+20 (10) 1234-5678','00201012345678','201012345678'])assert.equal(phoneSchema.parse(phone),'+201012345678');
 for(const prefix of ['010','011','012','015'])assert.equal(phoneSchema.safeParse(prefix+'12345678').success,true);
 assert.equal(phoneSchema.parse('+44 7911 123456'),'+447911123456');
});
test('incomplete or malformed Egyptian numbers cannot pass the international fallback',()=>{
 for(const phone of ['+201012345','+2010123456789','+201312345678','01312345678','0101234567','010123456789','+2001012345678','+20abc1012345678','+20','abcdefgh','12345678','+001012345678',''])assert.equal(phoneSchema.safeParse(phone).success,false,phone);
});
test('vehicle error points to an input; name is optional and either identifier is sufficient',()=>{
 const input={name:'',phone:'01012345678',carModel:'',plate:''};
 const parsed=joinSchema.safeParse(input);assert.equal(parsed.success,false);
 if(!parsed.success)assert.deepEqual(parsed.error.issues[0].path,['carModel']);
 assert.equal(joinSchema.safeParse({...input,carModel:'Corolla'}).success,true);
 assert.equal(joinSchema.safeParse({...input,plate:'أ ب ١٢٣'}).success,true);
});
