import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as apigatewayv2 from "aws-cdk-lib/aws-apigatewayv2";
import * as integrations from "aws-cdk-lib/aws-apigatewayv2-integrations";
import * as events from "aws-cdk-lib/aws-events";
import * as targets from "aws-cdk-lib/aws-events-targets";
import type { Construct } from "constructs";
import * as path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export class SpendingsCategorizerStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const table = new dynamodb.Table(this, "Table", {
      tableName: "spendings-categorizer",
      partitionKey: { name: "PK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "SK", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      timeToLiveAttribute: "expiresAt",
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    const backendDist = path.join(__dirname, "../../backend/dist/handlers");

    const sharedEnv = {
      TABLE_NAME: table.tableName,
      GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || "PLACEHOLDER",
      GOOGLE_IOS_CLIENT_ID: process.env.GOOGLE_IOS_CLIENT_ID || "",
      APPLE_CLIENT_ID: process.env.APPLE_CLIENT_ID || "com.lucasdelevy.aletheia",
      JWT_SECRET: process.env.JWT_SECRET || "CHANGE-ME-IN-PRODUCTION",
      ACCOUNT_KEY_SECRET:
        process.env.ACCOUNT_KEY_SECRET || "CHANGE-ME-32-BYTE-BASE64-KEY",
    };

    const authFunction = new lambda.Function(this, "AuthFunction", {
      functionName: "spendings-categorizer-auth",
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: "auth.handler",
      code: lambda.Code.fromAsset(backendDist, {
        exclude: ["statements.*", "categories.*", "accounts.*", "devices.*", "reminders.*"],
      }),
      environment: sharedEnv,
      timeout: cdk.Duration.seconds(30),
      memorySize: 256,
    });

    const statementsFunction = new lambda.Function(this, "StatementsFunction", {
      functionName: "spendings-categorizer-statements",
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: "statements.handler",
      code: lambda.Code.fromAsset(backendDist, {
        exclude: ["auth.*", "families.*", "categories.*", "accounts.*", "devices.*", "reminders.*"],
      }),
      environment: sharedEnv,
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
    });

    const familiesFunction = new lambda.Function(this, "FamiliesFunction", {
      functionName: "spendings-categorizer-families",
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: "families.handler",
      code: lambda.Code.fromAsset(backendDist, {
        exclude: ["auth.*", "statements.*", "categories.*", "accounts.*", "devices.*", "reminders.*"],
      }),
      environment: sharedEnv,
      timeout: cdk.Duration.seconds(30),
      memorySize: 256,
    });

    const categoriesFunction = new lambda.Function(this, "CategoriesFunction", {
      functionName: "spendings-categorizer-categories",
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: "categories.handler",
      code: lambda.Code.fromAsset(backendDist, {
        exclude: ["auth.*", "families.*", "accounts.*", "devices.*", "reminders.*"],
      }),
      environment: sharedEnv,
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
    });

    const accountsFunction = new lambda.Function(this, "AccountsFunction", {
      functionName: "spendings-categorizer-accounts",
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: "accounts.handler",
      code: lambda.Code.fromAsset(backendDist, {
        exclude: ["auth.*", "statements.*", "categories.*", "families.*", "devices.*", "reminders.*"],
      }),
      environment: sharedEnv,
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
    });

    const devicesFunction = new lambda.Function(this, "DevicesFunction", {
      functionName: "spendings-categorizer-devices",
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: "devices.handler",
      code: lambda.Code.fromAsset(backendDist, {
        exclude: ["auth.*", "statements.*", "categories.*", "families.*", "accounts.*", "pierre.*", "pluggy.*", "reminders.*"],
      }),
      environment: sharedEnv,
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
    });

    const remindersFunction = new lambda.Function(this, "RemindersFunction", {
      functionName: "spendings-categorizer-reminders",
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: "reminders.handler",
      code: lambda.Code.fromAsset(backendDist, {
        exclude: ["auth.*", "statements.*", "categories.*", "families.*", "accounts.*", "devices.*", "pierre.*", "pluggy.*"],
      }),
      environment: sharedEnv,
      timeout: cdk.Duration.seconds(10),
      memorySize: 256,
    });

    const pluggyFunction = new lambda.Function(this, "PluggyFunction", {
      functionName: "spendings-categorizer-pluggy",
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: "pluggy.handler",
      code: lambda.Code.fromAsset(backendDist, {
        exclude: ["auth.*", "families.*", "categories.*", "devices.*", "reminders.*", "pierre.*"],
      }),
      environment: {
        ...sharedEnv,
        PLUGGY_CLIENT_ID: process.env.PLUGGY_CLIENT_ID || "",
        PLUGGY_CLIENT_SECRET: process.env.PLUGGY_CLIENT_SECRET || "",
        PLUGGY_WEBHOOK_URL: process.env.PLUGGY_WEBHOOK_URL || "",
        PLUGGY_WEBHOOK_SECRET: process.env.PLUGGY_WEBHOOK_SECRET || "",
        PLUGGY_WEBHOOK_SECRET_PREVIOUS: process.env.PLUGGY_WEBHOOK_SECRET_PREVIOUS || "",
        APNS_KEY_ID: process.env.APNS_KEY_ID || "",
        APNS_TEAM_ID: process.env.APNS_TEAM_ID || "B2P4VVXRT2",
        APNS_BUNDLE_ID: process.env.APNS_BUNDLE_ID || "com.lucasdelevy.aletheia",
        APNS_KEY_P8: process.env.APNS_KEY_P8 || "",
        APNS_PRODUCTION: process.env.APNS_PRODUCTION || "false",
      },
      timeout: cdk.Duration.seconds(60),
      memorySize: 256,
    });

    const pierreFunction = new lambda.Function(this, "PierreFunction", {
      functionName: "spendings-categorizer-pierre",
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: "pierre.handler",
      code: lambda.Code.fromAsset(backendDist, {
        exclude: ["auth.*", "families.*", "categories.*", "devices.*", "reminders.*", "pluggy.*"],
      }),
      environment: {
        ...sharedEnv,
        APNS_KEY_ID: process.env.APNS_KEY_ID || "",
        APNS_TEAM_ID: process.env.APNS_TEAM_ID || "B2P4VVXRT2",
        APNS_BUNDLE_ID: process.env.APNS_BUNDLE_ID || "com.lucasdelevy.aletheia",
        APNS_KEY_P8: process.env.APNS_KEY_P8 || "",
        APNS_PRODUCTION: process.env.APNS_PRODUCTION || "false",
      },
      timeout: cdk.Duration.seconds(60),
      memorySize: 256,
    });

    new events.Rule(this, "PierreSyncSchedule", {
      schedule: events.Schedule.rate(cdk.Duration.minutes(5)),
      targets: [new targets.LambdaFunction(pierreFunction)],
    });

    new events.Rule(this, "PluggySyncSchedule", {
      schedule: events.Schedule.rate(cdk.Duration.minutes(5)),
      targets: [new targets.LambdaFunction(pluggyFunction)],
      enabled: false,
    });

    table.grantReadWriteData(authFunction);
    table.grantReadWriteData(statementsFunction);
    table.grantReadWriteData(familiesFunction);
    table.grantReadWriteData(categoriesFunction);
    table.grantReadWriteData(accountsFunction);
    table.grantReadWriteData(devicesFunction);
    table.grantReadWriteData(remindersFunction);
    table.grantReadWriteData(pierreFunction);
    table.grantReadWriteData(pluggyFunction);

    const httpApi = new apigatewayv2.HttpApi(this, "HttpApi", {
      apiName: "spendings-categorizer-api",
      corsPreflight: {
        allowOrigins: [
          "https://lucasdelevy.github.io",
          "http://localhost:5173",
        ],
        allowMethods: [
          apigatewayv2.CorsHttpMethod.GET,
          apigatewayv2.CorsHttpMethod.POST,
          apigatewayv2.CorsHttpMethod.PUT,
          apigatewayv2.CorsHttpMethod.DELETE,
          apigatewayv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ["Content-Type", "Authorization"],
        maxAge: cdk.Duration.hours(24),
      },
    });

    const authIntegration = new integrations.HttpLambdaIntegration(
      "AuthIntegration",
      authFunction,
    );
    const statementsIntegration = new integrations.HttpLambdaIntegration(
      "StatementsIntegration",
      statementsFunction,
    );
    const familiesIntegration = new integrations.HttpLambdaIntegration(
      "FamiliesIntegration",
      familiesFunction,
    );
    const categoriesIntegration = new integrations.HttpLambdaIntegration(
      "CategoriesIntegration",
      categoriesFunction,
    );
    const accountsIntegration = new integrations.HttpLambdaIntegration(
      "AccountsIntegration",
      accountsFunction,
    );
    const devicesIntegration = new integrations.HttpLambdaIntegration(
      "DevicesIntegration",
      devicesFunction,
    );
    const remindersIntegration = new integrations.HttpLambdaIntegration(
      "RemindersIntegration",
      remindersFunction,
    );
    httpApi.addRoutes({
      path: "/auth/google",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: authIntegration,
    });
    httpApi.addRoutes({
      path: "/auth/apple",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: authIntegration,
    });
    httpApi.addRoutes({
      path: "/auth/me",
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.DELETE],
      integration: authIntegration,
    });
    httpApi.addRoutes({
      path: "/auth/logout",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: authIntegration,
    });
    httpApi.addRoutes({
      path: "/auth/email",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: authIntegration,
    });
    httpApi.addRoutes({
      path: "/auth/tokens",
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.POST],
      integration: authIntegration,
    });
    httpApi.addRoutes({
      path: "/auth/tokens/{id}",
      methods: [apigatewayv2.HttpMethod.DELETE],
      integration: authIntegration,
    });
    httpApi.addRoutes({
      path: "/statements",
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.POST],
      integration: statementsIntegration,
    });
    httpApi.addRoutes({
      path: "/statements/{id}",
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.DELETE],
      integration: statementsIntegration,
    });
    httpApi.addRoutes({
      path: "/statements/{id}/assign-account",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: statementsIntegration,
    });
    httpApi.addRoutes({
      path: "/families",
      methods: [apigatewayv2.HttpMethod.POST, apigatewayv2.HttpMethod.PUT, apigatewayv2.HttpMethod.DELETE],
      integration: familiesIntegration,
    });
    httpApi.addRoutes({
      path: "/families/mine",
      methods: [apigatewayv2.HttpMethod.GET],
      integration: familiesIntegration,
    });
    httpApi.addRoutes({
      path: "/families/members",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: familiesIntegration,
    });
    httpApi.addRoutes({
      path: "/families/members/{email}",
      methods: [apigatewayv2.HttpMethod.DELETE, apigatewayv2.HttpMethod.PUT],
      integration: familiesIntegration,
    });

    httpApi.addRoutes({
      path: "/categories",
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.PUT],
      integration: categoriesIntegration,
    });
    httpApi.addRoutes({
      path: "/categories/recategorize",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: categoriesIntegration,
    });
    httpApi.addRoutes({
      path: "/categories/rename",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: categoriesIntegration,
    });
    httpApi.addRoutes({
      path: "/categories/ignore",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: categoriesIntegration,
    });
    httpApi.addRoutes({
      path: "/categories/hide",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: categoriesIntegration,
    });
    httpApi.addRoutes({
      path: "/categories/apply",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: categoriesIntegration,
    });

    httpApi.addRoutes({
      path: "/accounts",
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.POST],
      integration: accountsIntegration,
    });
    httpApi.addRoutes({
      path: "/accounts/{id}",
      methods: [apigatewayv2.HttpMethod.PUT, apigatewayv2.HttpMethod.DELETE],
      integration: accountsIntegration,
    });

    httpApi.addRoutes({
      path: "/devices",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: devicesIntegration,
    });
    httpApi.addRoutes({
      path: "/devices/{token}",
      methods: [apigatewayv2.HttpMethod.DELETE],
      integration: devicesIntegration,
    });

    httpApi.addRoutes({
      path: "/reminders",
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.POST],
      integration: remindersIntegration,
    });
    httpApi.addRoutes({
      path: "/reminders/settings",
      methods: [apigatewayv2.HttpMethod.PUT],
      integration: remindersIntegration,
    });
    httpApi.addRoutes({
      path: "/reminders/{id}",
      methods: [apigatewayv2.HttpMethod.PUT, apigatewayv2.HttpMethod.DELETE],
      integration: remindersIntegration,
    });
    httpApi.addRoutes({
      path: "/reminders/{id}/paid",
      methods: [apigatewayv2.HttpMethod.PUT],
      integration: remindersIntegration,
    });

    const pierreIntegration = new integrations.HttpLambdaIntegration(
      "PierreIntegration",
      pierreFunction,
    );
    httpApi.addRoutes({
      path: "/pierre/sync",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: pierreIntegration,
    });

    const pluggyIntegration = new integrations.HttpLambdaIntegration(
      "PluggyIntegration",
      pluggyFunction,
    );
    httpApi.addRoutes({
      path: "/pluggy/connect-token",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: pluggyIntegration,
    });
    httpApi.addRoutes({
      path: "/pluggy/items",
      methods: [apigatewayv2.HttpMethod.GET, apigatewayv2.HttpMethod.POST],
      integration: pluggyIntegration,
    });
    httpApi.addRoutes({
      path: "/pluggy/items/{id}",
      methods: [apigatewayv2.HttpMethod.DELETE],
      integration: pluggyIntegration,
    });
    httpApi.addRoutes({
      path: "/pluggy/sync",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: pluggyIntegration,
    });
    httpApi.addRoutes({
      path: "/pluggy/webhook",
      methods: [apigatewayv2.HttpMethod.POST],
      integration: pluggyIntegration,
    });

    const defaultStage = httpApi.defaultStage!.node
      .defaultChild as apigatewayv2.CfnStage;

    // Per-route Stage RouteSettings 404 when CloudFormation updates the stage
    // before those named routes exist; rollback hits the same API Gateway 404
    // and can leave $default with no deployed routes. Throttle only globally.
    defaultStage.autoDeploy = true;
    defaultStage.description = "auto-deploy; default throttling only";
    defaultStage.defaultRouteSettings = {
      throttlingBurstLimit: 100,
      throttlingRateLimit: 50,
    };

    new cdk.CfnOutput(this, "ApiUrl", {
      value: httpApi.apiEndpoint,
      description: "HTTP API Gateway endpoint URL",
    });

    new cdk.CfnOutput(this, "TableName", {
      value: table.tableName,
    });
  }
}
