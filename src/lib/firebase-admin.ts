import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
// Mandatory static JSON import (never fs.readFileSync or require)
import firebaseConfig from '../../firebase-applet-config.json';

const adminApp =
  getApps().length > 0
    ? getApps()[0]
    : initializeApp({
        projectId: firebaseConfig.projectId,
      });

export const adminAuth = getAuth(adminApp);
export const firebaseProjectId = firebaseConfig.projectId;
