package ke.co.victoryfarms.bpmaster;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
  @Override
  public void onCreate(Bundle savedInstanceState) {
    registerPlugin(BpmFilesPlugin.class);
    super.onCreate(savedInstanceState);
  }
}
