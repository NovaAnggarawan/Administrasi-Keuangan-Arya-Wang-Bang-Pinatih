import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { JenisTransaksiKegiatan, LaporanKegiatan, TransaksiKegiatan } from '../types';
import { clampStr, makeId } from '../utils/format';

function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesi pengguna belum aktif.');
  return uid;
}

export interface LaporanKegiatanInput {
  namaKegiatan: string;
  tanggalMulai: string;
  tanggalSelesai?: string;
  lokasi?: string;
  penanggungJawab?: string;
  saldoAwal?: number;
  keterangan?: string;
}

export async function createLaporanKegiatan(input: LaporanKegiatanInput): Promise<string> {
  const uid = requireUid();
  const id = makeId('KG');
  const nama = clampStr(input.namaKegiatan, 150);
  if (!nama) throw new Error('Nama kegiatan wajib diisi.');
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.tanggalMulai)) {
    throw new Error('Tanggal mulai kegiatan tidak valid.');
  }
  const selesai = (input.tanggalSelesai || '').trim();
  if (selesai && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(selesai)) {
    throw new Error('Tanggal selesai kegiatan tidak valid.');
  }
  const saldoAwal = Math.max(0, Math.round(Number(input.saldoAwal) || 0));

  try {
    await setDoc(doc(db, 'laporan_kegiatan', id), {
      namaKegiatan: nama,
      tanggalMulai: input.tanggalMulai,
      tanggalSelesai: selesai,
      lokasi: clampStr(input.lokasi || '', 150),
      penanggungJawab: clampStr(input.penanggungJawab || '', 120),
      saldoAwal,
      keterangan: clampStr(input.keterangan || '', 400),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `laporan_kegiatan/${id}`);
  }
}

export async function updateLaporanKegiatan(
  kegiatan: LaporanKegiatan,
  input: LaporanKegiatanInput,
): Promise<void> {
  const nama = clampStr(input.namaKegiatan, 150);
  if (!nama) throw new Error('Nama kegiatan wajib diisi.');
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.tanggalMulai)) {
    throw new Error('Tanggal mulai kegiatan tidak valid.');
  }
  const selesai = (input.tanggalSelesai || '').trim();
  if (selesai && !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(selesai)) {
    throw new Error('Tanggal selesai kegiatan tidak valid.');
  }
  const saldoAwal = Math.max(0, Math.round(Number(input.saldoAwal) || 0));

  try {
    await updateDoc(doc(db, 'laporan_kegiatan', kegiatan.id), {
      namaKegiatan: nama,
      tanggalMulai: input.tanggalMulai,
      tanggalSelesai: selesai,
      lokasi: clampStr(input.lokasi || '', 150),
      penanggungJawab: clampStr(input.penanggungJawab || '', 120),
      saldoAwal,
      keterangan: clampStr(input.keterangan || '', 400),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `laporan_kegiatan/${kegiatan.id}`);
  }
}

export async function deleteLaporanKegiatan(kegiatanId: string): Promise<void> {
  try {
    const q = query(
      collection(db, 'transaksi_kegiatan'),
      where('kegiatanId', '==', kegiatanId),
    );
    const snap = await getDocs(q);
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 400) {
      const batch = writeBatch(db);
      docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
    await deleteDoc(doc(db, 'laporan_kegiatan', kegiatanId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `laporan_kegiatan/${kegiatanId}`);
  }
}

export interface TransaksiKegiatanInput {
  kegiatanId: string;
  tanggal: string;
  jenis: JenisTransaksiKegiatan;
  uraian: string;
  jumlah: number;
  keterangan?: string;
}

export async function createTransaksiKegiatan(input: TransaksiKegiatanInput): Promise<string> {
  const uid = requireUid();
  const id = makeId('TK');
  const uraian = clampStr(input.uraian, 200);
  if (!uraian) {
    throw new Error(
      input.jenis === 'PEMASUKAN' ? 'Sumber pemasukan wajib diisi.' : 'Keperluan wajib diisi.',
    );
  }
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.tanggal)) {
    throw new Error('Tanggal transaksi tidak valid.');
  }
  const jumlah = Math.max(0, Math.round(Number(input.jumlah) || 0));
  if (jumlah <= 0) throw new Error('Jumlah uang harus lebih dari 0.');

  try {
    await setDoc(doc(db, 'transaksi_kegiatan', id), {
      kegiatanId: input.kegiatanId,
      tanggal: input.tanggal,
      jenis: input.jenis,
      uraian,
      jumlah,
      keterangan: clampStr(input.keterangan || '', 300),
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `transaksi_kegiatan/${id}`);
  }
}

export async function updateTransaksiKegiatan(
  item: TransaksiKegiatan,
  input: Omit<TransaksiKegiatanInput, 'kegiatanId'>,
): Promise<void> {
  const uraian = clampStr(input.uraian, 200);
  if (!uraian) {
    throw new Error(
      input.jenis === 'PEMASUKAN' ? 'Sumber pemasukan wajib diisi.' : 'Keperluan wajib diisi.',
    );
  }
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(input.tanggal)) {
    throw new Error('Tanggal transaksi tidak valid.');
  }
  const jumlah = Math.max(0, Math.round(Number(input.jumlah) || 0));
  if (jumlah <= 0) throw new Error('Jumlah uang harus lebih dari 0.');

  try {
    await updateDoc(doc(db, 'transaksi_kegiatan', item.id), {
      tanggal: input.tanggal,
      jenis: input.jenis,
      uraian,
      jumlah,
      keterangan: clampStr(input.keterangan || '', 300),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `transaksi_kegiatan/${item.id}`);
  }
}

export async function deleteTransaksiKegiatan(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'transaksi_kegiatan', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `transaksi_kegiatan/${id}`);
  }
}
