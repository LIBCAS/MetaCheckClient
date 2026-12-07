import { ChangeDetectionStrategy, Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-finish-batch-dialog',
  imports: [MatButtonModule, MatDialogModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title id="finish-batch-title">{{ 'batchFinish.confirmTitle' | translate }}</h2>
    <mat-dialog-content id="finish-batch-description">
      <p>{{ 'batchFinish.hint' | translate }}</p>
      <p>{{ 'batchFinish.confirmWarning' | translate }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" class="cancel-finish" [mat-dialog-close]="false">{{ 'batchFinish.cancel' | translate }}</button>
      <button mat-flat-button type="button" class="confirm-finish" [mat-dialog-close]="true">{{ 'batchFinish.action' | translate }}</button>
    </mat-dialog-actions>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FinishBatchDialog {}
